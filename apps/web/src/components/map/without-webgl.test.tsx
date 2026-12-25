import type { Activity, GraphJSON, RouteView, StopView } from "@gadaboo/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GraphIndex } from "@/lib/graph";

// The real MapLibre, in a browser without WebGL: jsdom has none. Its constructor throws there, and used to take the
// whole page with it, so each map sits in a boundary that says whether the page would have survived.
const move = vi.fn();
vi.mock("@/lib/queries", () => ({
  useLookupPlace: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useSetPlace: () => ({ mutate: move, isPending: false, error: null }),
}));
vi.mock("@/components/toast", () => ({ useToast: () => vi.fn() }));

// MapLibre makes its worker's address as it loads; jsdom can't, and nothing here gets as far as using it.
window.URL.createObjectURL ??= () => "blob:worker";

const { MapOrLine } = await import("../route-views");
const { PlaceEditor } = await import("../place-editor");
const { default: TripMap } = await import("./trip-map");
const { default: GlobeView } = await import("../graph/GlobeView");

class Page extends Component<{ children: ReactNode }, { crashed: string | null }> {
  override state = { crashed: null as string | null };
  static getDerivedStateFromError = (e: Error) => ({ crashed: e.message });
  override render() {
    return this.state.crashed ? <p>Crashed: {this.state.crashed}</p> : this.props.children;
  }
}

const stop = (id: string, code: string, name: string, lat: number, lon: number) =>
  ({ id, order: 0, nights: 4, arriveMode: "train", city: { code, name, lat, lon }, planned: [], legs: [], stays: [] }) as unknown as StopView;
const view = {
  route: { id: "r", name: "Main", tripId: "t", version: 1 },
  stops: [stop("s1", "TYO", "Tokyo", 35.68, 139.69), stop("s2", "KYO", "Kyoto", 35.01, 135.77)],
  homeLegs: [],
} as unknown as RouteView;
const activity = { id: "a1", title: "Shibuya Sky", lat: 35.6595, lon: 139.7004, placeStatus: "placed" } as unknown as Activity;

beforeEach(() => {
  move.mockReset();
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a browser without WebGL", () => {
  it("shows the route as a line, says why, and leaves the saved choice alone", async () => {
    localStorage.setItem("trippr.mapView", "map");
    render(
      <Page>
        <MapOrLine view={view} pinned={new Set()} />
      </Page>,
    );
    await waitFor(() => expect(screen.queryByTestId("line-map") ?? screen.queryByText(/^Crashed/)).toBeTruthy(), { timeout: 10_000 });
    expect(screen.queryByText(/^Crashed/)).toBeNull();
    expect(screen.getByTestId("map-unavailable").textContent).toBe("This browser can't draw the map, so here's the route as a line.");
    expect(screen.getAllByTestId("line-station")).toHaveLength(2);
    expect(localStorage.getItem("trippr.mapView")).toBe("map");
    // Someone who then picks the line has it, without the note; that choice is saved as always.
    fireEvent.click(screen.getByTestId("view-line"));
    expect(screen.queryByTestId("map-unavailable")).toBeNull();
    expect(localStorage.getItem("trippr.mapView")).toBe("line");
  }, 20_000);

  it("points to the link and coordinates box in place of the place map, and the box still works", async () => {
    render(
      <Page>
        <PlaceEditor activity={activity} />
      </Page>,
    );
    await waitFor(() => expect(screen.queryByTestId("place-map-unavailable") ?? screen.queryByText(/^Crashed/)).toBeTruthy(), { timeout: 10_000 });
    expect(screen.queryByText(/^Crashed/)).toBeNull();
    expect(screen.getByTestId("place-map-unavailable").textContent).toMatch(/Google Maps link or coordinates/);
    expect(screen.queryByText(/Drag the pin/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Pin location for Shibuya Sky"), { target: { value: "35.6, 139.7" } });
    fireEvent.click(screen.getByText("Set pin"));
    expect(move.mock.calls[0]![0]).toEqual({ id: "a1", body: { link: "35.6, 139.7" } });
  }, 20_000);

  it("tells the Map tab and the 3D view in the words they have always used", () => {
    const said = vi.fn();
    render(<TripMap items={[]} segments={{ type: "FeatureCollection", features: [] }} selected={null} fit={null} fly={null} onSelect={vi.fn()} onView={vi.fn()} onUnavailable={said} />);
    expect(said.mock.calls).toEqual([["This browser can't draw the map (no WebGL). Everything is in the list instead."]]);
    said.mockReset();
    const index = { byId: new Map(), out: new Map() } as unknown as GraphIndex;
    render(<GlobeView graph={{ nodes: [], edges: [] } as unknown as GraphJSON} index={index} selected={null} step={null} camera={null} onSelect={vi.fn()} onUnavailable={said} />);
    expect(said.mock.calls).toEqual([["This browser can't draw the 3D view (no WebGL)."]]);
  });
});
