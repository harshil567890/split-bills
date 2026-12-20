export interface Queryable {
  query<Row extends object = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>
  exec(sql: string): Promise<unknown>
}

export interface Database extends Queryable {
  transaction<T>(execute: (tx: Queryable) => Promise<T>): Promise<T>
  close(): Promise<void>
}
