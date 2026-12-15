/** Chuyển kết quả truy vấn (Date, mảng Result của postgres.js) thành dữ liệu JSON thuần để truyền sang Client Component. */
export function plain<T>(v: T): Jsonified<T> {
  return JSON.parse(JSON.stringify(v));
}

export type Jsonified<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Jsonified<U>[]
    : T extends object
      ? { [K in keyof T]: Jsonified<T[K]> }
      : T;
