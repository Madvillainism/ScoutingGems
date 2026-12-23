import type { GraphLink, ModelKey, ScoutingData } from "../types/scouting";
import { hybridIds, nodeMatchesFilters, type NodeFilterState } from "./data";
import type { ScoutingState } from "./scoutingState";

interface Point {
  x: number;
  y: number;
}

interface CameraState {
  scale: number;
  tx: number;
  ty: number;
}

interface RendererOptions {
  canvas: HTMLCanvasElement;
  data: ScoutingData;
  onSelect: (id: number | null) => void;
  onHover: (id: number | null, point: Point) => void;
}

const PADDING = 34;
const DURATION = 500;
const MAX_SCALE = 8;
const FOCUS_DURATION = 350;
const FOCUS_NEIGHBORS = 5;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Renderer Canvas puro: 404 nodos, sin dependencias externas. */
export class GraphRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private data: ScoutingData;
  private onSelect: RendererOptions["onSelect"];
  private onHover: RendererOptions["onHover"];

  private width = 0;
  private height = 0;
  private scale = 1;
  private tx = 0;
  private ty = 0;
  /** Interpolacion de camara en curso; el estado anterior se conserva en `from`. */
  private cameraAnim: { from: CameraState; to: CameraState; start: number } | null = null;

  private model: ModelKey;
  private positions = new Map<number, Point>();
  private from = new Map<number, Point>();
  private to = new Map<number, Point>();
  private animStart = 0;

  private selectedId: number | null = null;
  private compareId: number | null = null;
  private hoverId: number | null = null;
  private leagueFilter = "ALL";
  private roleFilter = "ALL";
  private ageFilter = "ALL";
  private archetypeFilter = "ALL";
  private styleFilter = "ALL";
  private hybridsOnly = false;
  private hybridSet = new Set<number>();

  private dragging = false;
  private moved = false;
  private dragFrom: Point = { x: 0, y: 0 };

  constructor(options: RendererOptions) {
    this.canvas = options.canvas;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D no disponible");
    this.ctx = ctx;
    this.data = options.data;
    this.onSelect = options.onSelect;
    this.onHover = options.onHover;
    this.model = "lightgcn";
    this.hybridSet = hybridIds(this.data, this.model);
    this.bindEvents();
    this.resize();
    this.setModel(this.model, false);
    requestAnimationFrame(this.loop);
  }

  // -------------------------------------------------------------------------
  // API publica
  // -------------------------------------------------------------------------
  setModel(model: ModelKey, animate = true): void {
    this.model = model;
    this.hybridSet = hybridIds(this.data, model);
    const next = this.layoutFor(model);
    if (animate && this.positions.size) {
      this.from = new Map(this.positions);
      this.to = next;
      this.animStart = performance.now();
    } else {
      this.positions = next;
      this.from = new Map(next);
      this.to = new Map(next);
      this.fit();
    }
  }

  updateState(state: Readonly<ScoutingState>): void {
    this.selectedId = state.selectedPlayerId;
    this.compareId = state.comparePlayerId;
    this.leagueFilter = state.leagueFilter;
    this.roleFilter = state.roleFilter;
    this.ageFilter = state.ageFilter ?? "ALL";
    this.archetypeFilter = state.archetypeFilter ?? "ALL";
    this.styleFilter = state.styleFilter ?? "ALL";
    this.hybridsOnly = state.highlightHybridsOnly;
  }

  fit(): void {
    const points = [...this.positions.values()];
    if (!points.length) return;
    // fit() es la restauracion explicita: cancela cualquier interpolacion en curso.
    this.cameraAnim = null;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs) || 1;
    const spanY = Math.max(...ys) - Math.min(...ys) || 1;
    this.scale = Math.min(
      (this.width - PADDING * 2) / spanX,
      (this.height - PADDING * 2) / spanY,
    );
    this.tx = this.width / 2 - ((Math.min(...xs) + Math.max(...xs)) / 2) * this.scale;
    this.ty = this.height / 2 - ((Math.min(...ys) + Math.max(...ys)) / 2) * this.scale;
  }

  /** Aristas activas: capa reprocesada con contexto/Clutch/BSI si está disponible. */
  private activeLinks(): GraphLink[] {
    const model = this.data.models[this.model];
    return model.adjusted_links?.length ? model.adjusted_links : model.links;
  }

  /** Encuadra el nodo y hasta 5 vecinos top-5 por peso del modelo activo. */
  focusNode(id: number): void {
    const nodePoint = this.positions.get(id);
    if (!nodePoint) return;

    const bestWeight = new Map<number, number>();
    for (const link of this.activeLinks()) {
      const other = link.source === id ? link.target : link.target === id ? link.source : null;
      if (other === null) continue;
      const previous = bestWeight.get(other);
      if (previous === undefined || link.weight > previous) bestWeight.set(other, link.weight);
    }
    const neighbors = [...bestWeight.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, FOCUS_NEIGHBORS)
      .map(([other]) => other);

    const points = [id, ...neighbors]
      .map((other) => this.positions.get(other))
      .filter((p): p is Point => !!p);
    if (!points.length) return;

    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = maxX - minX || 1;
    const spanY = maxY - minY || 1;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const floor = Math.min(MAX_SCALE, Math.max(0.15, this.baseScale() * 2.5));
    const targetScale = Math.min(
      MAX_SCALE,
      Math.max(
        floor,
        Math.min(
          (this.width - PADDING * 2) / spanX,
          (this.height - PADDING * 2) / spanY,
        ),
      ),
    );
    const target: CameraState = {
      scale: targetScale,
      tx: this.width / 2 - cx * targetScale,
      ty: this.height / 2 - cy * targetScale,
    };

    // Anti-repeticion: si ya esta encuadrado, no relanzamos la animacion.
    const nodeScreen = this.screen(nodePoint);
    const nodeInside = nodeScreen.x >= -PADDING && nodeScreen.x <= this.width + PADDING
      && nodeScreen.y >= -PADDING && nodeScreen.y <= this.height + PADDING;
    const boxCenter = this.screen({ x: cx, y: cy });
    const centerShift = Math.hypot(boxCenter.x - this.width / 2, boxCenter.y - this.height / 2);
    const zoomClose = Math.abs(this.scale - targetScale) <= targetScale * 0.1;
    if (nodeInside && zoomClose && centerShift <= PADDING * 2) return;

    // Se guarda la camara anterior en `from`; fit() permite restaurar la vista completa.
    this.cameraAnim = {
      from: { scale: this.scale, tx: this.tx, ty: this.ty },
      to: target,
      start: performance.now(),
    };
  }

  // -------------------------------------------------------------------------
  // Layout / coordenadas
  // -------------------------------------------------------------------------
  private layoutFor(model: ModelKey): Map<number, Point> {
    const raw = this.data.models[model].positions;
    const entries = this.data.nodes
      .map((n) => ({ id: n.id, p: raw[String(n.id)] }))
      .filter((e): e is { id: number; p: [number, number] } => !!e.p);
    const xs = entries.map((e) => e.p[0]);
    const ys = entries.map((e) => e.p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = maxX - minX || 1;
    const spanY = maxY - minY || 1;
    return new Map(
      entries.map(({ id, p }) => [
        id,
        {
          x: ((p[0] - minX) / spanX) * 1000,
          y: ((p[1] - minY) / spanY) * 1000,
        },
      ]),
    );
  }

  /** Zoom de referencia (vista completa) usado como suelo del focus. */
  private baseScale(): number {
    const points = [...this.positions.values()];
    if (!points.length) return 1;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs) || 1;
    const spanY = Math.max(...ys) - Math.min(...ys) || 1;
    return Math.max(
      0.15,
      Math.min(
        (this.width - PADDING * 2) / spanX,
        (this.height - PADDING * 2) / spanY,
      ),
    );
  }

  private screen(point: Point): Point {
    return { x: point.x * this.scale + this.tx, y: point.y * this.scale + this.ty };
  }

  private hitTest(x: number, y: number): number | null {
    let best: number | null = null;
    let bestDistance = 12 * 12;
    for (const [id, point] of this.positions) {
      if (!this.visible(id)) continue;
      const s = this.screen(point);
      const distance = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = id;
      }
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // Eventos
  // -------------------------------------------------------------------------
  private bindEvents(): void {
    const rectPoint = (event: PointerEvent | WheelEvent): Point => {
      const rect = this.canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    this.canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      this.cameraAnim = null;
      const p = rectPoint(event);
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const next = Math.max(0.15, Math.min(MAX_SCALE, this.scale * factor));
      this.tx = p.x - ((p.x - this.tx) / this.scale) * next;
      this.ty = p.y - ((p.y - this.ty) / this.scale) * next;
      this.scale = next;
    }, { passive: false });

    this.canvas.addEventListener("pointerdown", (event) => {
      this.cameraAnim = null;
      this.dragging = true;
      this.moved = false;
      this.dragFrom = rectPoint(event);
      this.canvas.setPointerCapture(event.pointerId);
    });

    this.canvas.addEventListener("pointermove", (event) => {
      const p = rectPoint(event);
      if (this.dragging) {
        const dx = p.x - this.dragFrom.x;
        const dy = p.y - this.dragFrom.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.moved = true;
        this.tx += dx;
        this.ty += dy;
        this.dragFrom = p;
        return;
      }
      const id = this.hitTest(p.x, p.y);
      if (id !== this.hoverId) {
        this.hoverId = id;
        this.onHover(id, p);
        this.canvas.style.cursor = id == null ? "grab" : "pointer";
      }
    });

    this.canvas.addEventListener("pointerup", (event) => {
      if (this.dragging && !this.moved) {
        const p = rectPoint(event);
        this.onSelect(this.hitTest(p.x, p.y));
      }
      this.dragging = false;
    });
    this.canvas.addEventListener("pointerleave", () => {
      if (this.hoverId !== null) {
        this.hoverId = null;
        this.onHover(null, { x: 0, y: 0 });
      }
      this.dragging = false;
    });

    window.addEventListener("resize", () => this.resize());
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // -------------------------------------------------------------------------
  // Dibujo
  // -------------------------------------------------------------------------
  private loop = (now: number): void => {
    if (this.cameraAnim) {
      const anim = this.cameraAnim;
      const t = Math.min(1, (now - anim.start) / FOCUS_DURATION);
      const k = easeOut(t);
      this.scale = anim.from.scale + (anim.to.scale - anim.from.scale) * k;
      this.tx = anim.from.tx + (anim.to.tx - anim.from.tx) * k;
      this.ty = anim.from.ty + (anim.to.ty - anim.from.ty) * k;
      if (t >= 1) this.cameraAnim = null;
    }
    if (this.animStart > 0) {
      const t = Math.min(1, (now - this.animStart) / DURATION);
      const k = easeOut(t);
      for (const [id, from] of this.from) {
        const to = this.to.get(id);
        if (!to) continue;
        this.positions.set(id, {
          x: from.x + (to.x - from.x) * k,
          y: from.y + (to.y - from.y) * k,
        });
      }
      if (t >= 1) this.animStart = 0;
    }
    this.draw();
    requestAnimationFrame(this.loop);
  };

  private visible(id: number): boolean {
    const node = this.data.nodes.find((n) => n.id === id);
    if (!node) return false;
    const filters: NodeFilterState = {
      leagueFilter: this.leagueFilter,
      roleFilter: this.roleFilter,
      ageFilter: this.ageFilter,
      archetypeFilter: this.archetypeFilter,
      styleFilter: this.styleFilter,
    };
    if (!nodeMatchesFilters(node, filters)) return false;
    if (this.hybridsOnly && !this.hybridSet.has(id)) return false;
    return true;
  }

  private draw(): void {
    const ctx = this.ctx;
    const light = document.documentElement.dataset.theme === "light";
    ctx.clearRect(0, 0, this.width, this.height);

    const nodeById = new Map(this.data.nodes.map((n) => [n.id, n]));
    const egonet = new Set<number>();
    if (this.selectedId != null) {
      egonet.add(this.selectedId);
      for (const link of this.activeLinks()) {
        if (link.source === this.selectedId) egonet.add(link.target);
        if (link.target === this.selectedId) egonet.add(link.source);
      }
    }

    // Aristas
    for (const link of this.activeLinks()) {
      if (!this.visible(link.source) || !this.visible(link.target)) continue;
      const a = this.positions.get(link.source);
      const b = this.positions.get(link.target);
      if (!a || !b) continue;
      const pa = this.screen(a);
      const pb = this.screen(b);
      const na = nodeById.get(link.source);
      const nb = nodeById.get(link.target);
      const inEgo = this.selectedId != null && egonet.has(link.source) && egonet.has(link.target)
        && (link.source === this.selectedId || link.target === this.selectedId);
      const hybridRole = !!na && !!nb && na.role !== nb.role;

      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      if (inEgo) {
        ctx.setLineDash(hybridRole ? [7, 5] : []);
        ctx.lineWidth = hybridRole ? 2.6 : 2.1;
        ctx.strokeStyle = hybridRole ? "#F77F00" : light ? "#670E36" : "#95BFE5";
        ctx.globalAlpha = 0.95;
      } else {
        ctx.setLineDash([]);
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = light ? "#9c8a97" : "#7F93AC";
        ctx.globalAlpha = this.selectedId != null ? 0.07 : this.hybridsOnly ? 0.06 : 0.24;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Nodos
    for (const node of this.data.nodes) {
      if (!this.visible(node.id)) continue;
      const point = this.positions.get(node.id);
      if (!point) continue;
      const p = this.screen(point);
      if (p.x < -20 || p.y < -20 || p.x > this.width + 20 || p.y > this.height + 20) continue;
      const tier = this.data.meta.leagues[node.league_id]?.tier ?? 1;
      const isSelected = node.id === this.selectedId;
      const isCompare = node.id === this.compareId;
      const isHover = node.id === this.hoverId;
      const inEgo = egonet.has(node.id);
      const color = this.data.meta.role_colors[node.role] ?? "#64748b";
      const radius = isSelected || isCompare ? 8 : isHover ? 7 : inEgo ? 6 : 4.4;

      if (isSelected || isCompare || isHover) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + 5, 0, Math.PI * 2);
        ctx.strokeStyle = isCompare ? "#38BDF8" : "#F77F00";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = light ? "#ffffff" : "#0f172a";
      ctx.stroke();

      if (tier === 2) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + 3, 0, Math.PI * 2);
        ctx.strokeStyle = light ? "#670E36" : "#95BFE5";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      if (isSelected || isCompare || isHover) {
        ctx.fillStyle = light ? "#0f172a" : "#e2e8f0";
        ctx.font = "600 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(node.name.split(" ").slice(-1)[0], p.x, p.y - radius - 9);
      }
    }
  }
}
