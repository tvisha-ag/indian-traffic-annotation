import raw from "../data/dataset.json";

export type ClassName =
  | "car"
  | "two_wheeler"
  | "auto_rickshaw"
  | "bus"
  | "truck"
  | "pedestrian"
  | "traffic_sign";

export interface Box {
  c: ClassName;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface Frame {
  key: string;
  index: number;
  credit: { photographer: string; page: string; pexelsId: number };
  size: { w: number; h: number };
  counts: Record<ClassName, number>;
  objects: number;
  boxes: Box[];
  groups: Partial<Record<ClassName, number[]>>;
  crop: number[];
  privacy: { faces: number; plates: number };
  review: { candidates: number; kept: number; relabelled: number; dropped: number; added: number };
}

export interface ClassMeta {
  id: number;
  name: ClassName;
  count: number;
  images: number;
}

export interface Dataset {
  name: string;
  release: string;
  classes: ClassMeta[];
  totals: {
    images: number;
    objects: number;
    classes: number;
    errors: number;
    warnings: number;
    facesBlurred: number;
    platesBlurred: number;
  };
  review: { candidates: number; kept: number; relabelled: number; dropped: number; added: number };
  checker: {
    boxes: number;
    images: number;
    labelFiles: number;
    classCounts: Record<string, number>;
    errors: { code: string; message: string }[];
    warnings: { code: string; message: string }[];
    infos: { code: string; message: string }[];
    checkedImages: number;
  };
  frames: Frame[];
}

export const dataset = raw as unknown as Dataset;

export const CLASS_ORDER: ClassName[] = [
  "car",
  "two_wheeler",
  "auto_rickshaw",
  "bus",
  "truck",
  "pedestrian",
  "traffic_sign",
];

/** Bright colours for boxes drawn over photographs. */
export const CLASS_COLOR: Record<ClassName, string> = {
  car: "#4c9aff",
  two_wheeler: "#f5b62b",
  auto_rickshaw: "#f0553d",
  bus: "#a47be0",
  truck: "#ff8b3d",
  pedestrian: "#2fd3a5",
  traffic_sign: "#ff5fa8",
};

/** Darker versions that stay readable as text / chips on the paper background. */
export const CLASS_INK: Record<ClassName, string> = {
  car: "#1f5fbf",
  two_wheeler: "#8c6200",
  auto_rickshaw: "#bf3a22",
  bus: "#6b45a8",
  truck: "#a85000",
  pedestrian: "#0f7f63",
  traffic_sign: "#b02a68",
};

export const CLASS_LABEL: Record<ClassName, string> = {
  car: "car",
  two_wheeler: "two_wheeler",
  auto_rickshaw: "auto_rickshaw",
  bus: "bus",
  truck: "truck",
  pedestrian: "pedestrian",
  traffic_sign: "traffic_sign",
};

/** Short names used on top of photographs so labels stay small. */
export const CLASS_SHORT: Record<ClassName, string> = {
  car: "car",
  two_wheeler: "2-wheeler",
  auto_rickshaw: "auto-rickshaw",
  bus: "bus",
  truck: "truck",
  pedestrian: "pedestrian",
  traffic_sign: "traffic sign",
};

const frameModules = import.meta.glob("../assets/frames/*.jpg", {
  eager: true,
  import: "default",
}) as Record<string, string>;

const checkedModules = import.meta.glob("../assets/checked/*.jpg", {
  eager: true,
  import: "default",
}) as Record<string, string>;

const frameSrcMap: Record<string, string> = {};
for (const [path, url] of Object.entries(frameModules)) {
  frameSrcMap[path.split("/").pop()!.replace(".jpg", "")] = url;
}

const checkedSrcMap: Record<string, string> = {};
for (const [path, url] of Object.entries(checkedModules)) {
  checkedSrcMap[path.split("/").pop()!.replace(".jpg", "")] = url;
}

export function frameSrc(key: string): string {
  return frameSrcMap[key] ?? "";
}

export function checkedSrc(key: string): string {
  return checkedSrcMap[key] ?? "";
}

export function sortedClassCounts(frame: Frame): { name: ClassName; count: number }[] {
  return CLASS_ORDER.map((name) => ({ name, count: frame.counts[name] ?? 0 }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || CLASS_ORDER.indexOf(a.name) - CLASS_ORDER.indexOf(b.name));
}

export function classCount(name: ClassName): number {
  return dataset.classes.find((c) => c.name === name)?.count ?? 0;
}

export function framesWithClass(name: ClassName): number {
  return dataset.frames.filter((f) => (f.counts[name] ?? 0) > 0).length;
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
