import type { ModelKey } from "../types/scouting";

export interface ScoutingState {
  activeModel: ModelKey;
  selectedPlayerId: number | null;
  comparePlayerId: number | null;
  leagueFilter: "ALL" | string;
  roleFilter: "ALL" | string;
  ageFilter: "ALL" | string;
  archetypeFilter: "ALL" | string;
  styleFilter: "ALL" | string;
  contextMode: "raw" | "team_adjusted";
  highlightHybridsOnly: boolean;
  searchQuery: string;
}

export type StateKey = keyof ScoutingState;
type Listener = (state: Readonly<ScoutingState>, key: StateKey, value: unknown) => void;

interface ChangeDetail {
  key: StateKey;
  value: unknown;
  state: Readonly<ScoutingState>;
}

const INITIAL: ScoutingState = {
  activeModel: "lightgcn",
  selectedPlayerId: null,
  comparePlayerId: null,
  leagueFilter: "ALL",
  roleFilter: "ALL",
  ageFilter: "ALL",
  archetypeFilter: "ALL",
  styleFilter: "ALL",
  contextMode: "raw",
  highlightHybridsOnly: false,
  searchQuery: "",
};

/** Store minimo sobre EventTarget, sin frameworks. */
export class ScoutingStore extends EventTarget {
  private state: ScoutingState = { ...INITIAL };

  get snapshot(): Readonly<ScoutingState> {
    return { ...this.state };
  }

  get<K extends StateKey>(key: K): ScoutingState[K] {
    return this.state[key];
  }

  set<K extends StateKey>(key: K, value: ScoutingState[K]): void {
    if (this.state[key] === value) return;
    this.state[key] = value;
    const detail: ChangeDetail = { key, value, state: this.snapshot };
    this.dispatchEvent(new CustomEvent<ChangeDetail>("change", { detail }));
    this.dispatchEvent(new CustomEvent<ChangeDetail>(key, { detail }));
  }

  patch(partial: Partial<ScoutingState>): void {
    for (const [key, value] of Object.entries(partial) as [StateKey, never][]) {
      if (this.state[key] !== value) this.set(key, value);
    }
  }

  /** Suscripcion a una clave concreta o a cualquier cambio. Devuelve unsubscribe. */
  subscribe(key: StateKey | "change", listener: Listener): () => void {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<ChangeDetail>).detail;
      listener(detail.state, detail.key, detail.value);
    };
    this.addEventListener(key, handler);
    return () => this.removeEventListener(key, handler);
  }
}

export const scoutingState = new ScoutingStore();
