import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import type { CsvRow } from "../src/types";
const mock = vi.hoisted(() => ({
  createClient: vi.fn(),
  from: vi.fn(),
  inserted: [] as { table: string; values: unknown }[],
  fail: false,
  errorCode: null as string | null,
  present: [] as Record<string, unknown>[],
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mock.createClient }));
let api: typeof import("../src/api");
const r: CsvRow = {
  numero_fila: 1,
  fecha_valor: "2026-01-10",
  fecha_operacion: "2026-01-10",
  importe: "-10.00",
  moneda: "EUR",
  concepto: "Ficticio",
  entidad_csv: "Banco ficticio",
  nombre_producto_csv: "Cuenta ficticia",
  tipo_producto_csv: "Cuenta",
  tipo_movimiento: "gasto",
  categoria_csv: "Prueba",
  nota: "",
};
beforeAll(async () => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://ficticio.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_ficticio");
  mock.from.mockImplementation((table: string) => {
    let reading = false;
    const q = {
      insert: (values: unknown) => {
        mock.inserted.push({ table, values });
        return q;
      },
      select: () => {
        reading = true;
        return q;
      },
      in: () => q,
      eq: () => q,
      order: () => q,
      range: async () => ({ data: [{ numero_fila: 1 }], error: null }),
      single: async () => ({ data: { id: "batch" }, error: null }),
      then: (ok: (r: unknown) => unknown, fail: (e: unknown) => unknown) =>
        Promise.resolve(
          reading
            ? { data: mock.present, error: null }
            : mock.fail
              ? {
                  data: null,
                  error: { message: "Fallo simulado", code: mock.errorCode },
                }
              : { data: null, error: null },
        ).then(ok, fail),
    };
    return q;
  });
  mock.createClient.mockReturnValue({ from: mock.from });
  api = await import("../src/api");
});
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => {
  mock.inserted = [];
  mock.fail = false;
  mock.errorCode = null;
  mock.present = [];
  mock.from.mockClear();
});
describe("API de preparación sin acceso externo", () => {
  it("reanuda solo ordinales ausentes sin UPDATE, UPSERT ni DELETE", async () => {
    const progress = vi.fn();
    expect(
      await api.prepare(
        "owner",
        2026,
        { name: "ficticio.csv" } as File,
        "a".repeat(64),
        [r, { ...r, numero_fila: 2 }, { ...r, numero_fila: 3 }],
        progress,
        "batch",
      ),
    ).toBe("batch");
    expect(mock.inserted).toEqual([
      {
        table: "fintin_importacion_filas",
        values: [
          { ...r, numero_fila: 2, importacion_id: "batch", user_id: "owner" },
          { ...r, numero_fila: 3, importacion_id: "batch", user_id: "owner" },
        ],
      },
    ]);
    expect(progress).toHaveBeenLastCalledWith(100);
  });
  it("crea metadatos solo con las columnas que tienen GRANT", async () => {
    await api.prepare(
      "owner",
      2026,
      { name: "ficticio.csv" } as File,
      "b".repeat(64),
      [r],
      vi.fn(),
    );
    expect(mock.inserted[0]).toEqual({
      table: "fintin_importaciones",
      values: {
        user_id: "owner",
        ejercicio: 2026,
        nombre_archivo: "ficticio.csv",
        sha256_archivo: "b".repeat(64),
        filas_esperadas: 1,
      },
    });
  });
  it("propaga errores de carga y no confirma nada por sí misma", async () => {
    mock.fail = true;
    await expect(
      api.prepare(
        "owner",
        2026,
        { name: "ficticio.csv" } as File,
        "b".repeat(64),
        [r, { ...r, numero_fila: 2 }],
        vi.fn(),
        "batch",
      ),
    ).rejects.toThrow("Fallo simulado");
  });
  it("rechaza claves secretas o JWT con service_role", () => {
    expect(api.publicKey("sb_secret_ficticio")).toBe(false);
    expect(
      api.publicKey(
        "a." + btoa(JSON.stringify({ role: "service_role" })) + ".b",
      ),
    ).toBe(false);
    expect(
      api.publicKey("a." + btoa(JSON.stringify({ role: "anon" })) + ".b"),
    ).toBe(true);
    expect(api.publicKey("sb_publishable_ficticio")).toBe(true);
  });
});

const manual = {
  id: "20000000-0000-0000-0000-000000000001",
  cuenta_id: "account",
  fecha_valor: "2026-01-10",
  fecha_operacion: "2026-01-10",
  importe: "-10.00",
  moneda: "EUR",
  concepto: "Ficticio",
  tipo_movimiento: "gasto" as const,
  categoria_id: null,
  categoria_csv: "Prueba",
  nota: "",
  entidad_csv: "Entidad CSV ficticia",
  nombre_producto_csv: "Producto CSV ficticio",
  tipo_producto_csv: "Cuenta",
};
describe("Carga manual atómica y reintentos", () => {
  it("envía un único INSERT y fuerza origen, propietario y columnas permitidas", async () => {
    await api.importManual("owner", [
      {
        ...manual,
        user_id: "other",
        origen: "csv",
        importacion_id: "forbidden",
      } as typeof manual,
      { ...manual, id: "20000000-0000-0000-0000-000000000002" },
    ]);
    expect(mock.inserted).toHaveLength(1);
    expect(mock.inserted[0].table).toBe("fintin_movimientos");
    const inserted = mock.inserted[0].values as Record<string, unknown>[];
    expect(
      inserted.every((r) => r.user_id === "owner" && r.origen === "manual"),
    ).toBe(true);
    expect(inserted[0]).not.toHaveProperty("importacion_id");
    expect(inserted[0]).toMatchObject({
      entidad_csv: manual.entidad_csv,
      nombre_producto_csv: manual.nombre_producto_csv,
      tipo_producto_csv: manual.tipo_producto_csv,
    });
  });
  it("reconoce una carga ya confirmada sin insertar duplicados ni actualizar", async () => {
    mock.fail = true;
    mock.errorCode = "23505";
    mock.present = [manual];
    await expect(api.importManual("owner", [manual])).resolves.toBeUndefined();
    expect(mock.inserted).toHaveLength(1);
  });
  it("no afirma éxito si faltan UUID o los datos difieren tras un conflicto", async () => {
    mock.fail = true;
    mock.errorCode = "23505";
    await expect(api.importManual("owner", [manual])).rejects.toThrow(
      "Fallo simulado",
    );
    mock.present = [{ ...manual, cuenta_id: "other" }];
    await expect(api.importManual("owner", [manual])).rejects.toThrow(
      "Fallo simulado",
    );
  });
  it("no reintenta automáticamente un fallo de red ni acepta cargas vacías", async () => {
    mock.fail = true;
    await expect(api.importManual("owner", [manual])).rejects.toThrow(
      "Fallo simulado",
    );
    expect(mock.inserted).toHaveLength(1);
    await expect(api.importManual("owner", [])).rejects.toThrow("Carga manual");
  });
});

describe("Totales de movimientos filtrados", () => {
  it("prepara todas las filas del informe con los mismos filtros y orden antes de imprimir", async () => {
    const calls: unknown[][] = [];
    const buildQuery = (table: string) => {
      expect(table).toBe("fintin_movimientos");
      const q: Record<string, unknown> = {};
      for (const method of [
        "select",
        "eq",
        "gte",
        "lte",
        "is",
        "ilike",
        "in",
        "order",
      ])
        q[method] = (...args: unknown[]) => {
          calls.push([method, ...args]);
          return q;
        };
      q.range = async (from: number, to: number) => {
        calls.push(["range", from, to]);
        return {
          error: null,
          data:
            from === 0
              ? Array.from({ length: 1000 }, (_, i) => ({
                  id: String(i),
                  importe: "10.00",
                  moneda: "EUR",
                  fecha_valor: "2026-01-10",
                }))
              : [
                  {
                    id: "last",
                    importe: "-0.01",
                    moneda: "EUR",
                    fecha_valor: "2026-01-10",
                  },
                ],
        };
      };
      return q;
    };
    mock.from
      .mockImplementationOnce(buildQuery)
      .mockImplementationOnce(buildQuery);
    const filters = {
      from: "2026-01-01",
      to: "2026-12-31",
      account: "a",
      category: "__none",
      kind: "gasto",
      origin: "manual",
      search: "10%_",
      searchNote: "nota_",
      entity: "Banco",
      currency: "EUR",
    };
    const rows = await api.movementsForPrint(
      "owner",
      filters,
      ["a"],
      { key: "amount", direction: "asc" },
      { accounts: [], categories: [] },
    );
    expect(rows).toHaveLength(1001);
    expect(rows[0].id).toBe("last");
    expect(calls).toEqual(
      expect.arrayContaining([
        ["eq", "user_id", "owner"],
        ["gte", "fecha_valor", filters.from],
        ["lte", "fecha_valor", filters.to],
        ["eq", "cuenta_id", "a"],
        ["eq", "moneda", "EUR"],
        ["is", "categoria_id", null],
        ["eq", "tipo_movimiento", "gasto"],
        ["eq", "origen", "manual"],
        ["ilike", "concepto", "%10\\%\\_%"],
        ["ilike", "nota", "%nota\\_%"],
        ["in", "cuenta_id", ["a"]],
        ["range", 0, 999],
        ["range", 1000, 1999],
      ]),
    );
  });
  it("ordena el conjunto completo antes de paginar, incluyendo filas posteriores al límite de mil", async () => {
    const ranges: number[][] = [];
    const q = {
      select: () => q,
      eq: () => q,
      gte: () => q,
      lte: () => q,
      order: () => q,
      range: async (from: number, to: number) => {
        ranges.push([from, to]);
        return {
          error: null,
          data:
            from === 0
              ? Array.from({ length: 1000 }, (_, i) => ({
                  id: String(i),
                  importe: "10.00",
                  moneda: "EUR",
                }))
              : [{ id: "last", importe: "-0.01", moneda: "EUR" }],
        };
      },
    };
    mock.from.mockImplementationOnce(() => q).mockImplementationOnce(() => q);
    const result = await api.movements(
      "owner",
      {
        from: "2026-01-01",
        to: "2026-12-31",
        account: "",
        category: "",
        kind: "",
        origin: "",
        search: "",
        searchNote: "",
        entity: "",
        currency: "",
      },
      0,
      undefined,
      { key: "amount", direction: "asc" },
    );
    expect(result.rows).toHaveLength(50);
    expect(result.rows[0].id).toBe("last");
    expect(result.count).toBe(1001);
    expect(result.totals).toEqual([
      {
        currency: "EUR",
        total: "9999.99",
        positive: "10000.00",
        negative: "-0.01",
      },
    ]);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });
  it("suma más de mil resultados con decimales exactos y separa las monedas aplicando todos los filtros", async () => {
    const queries: { columns: string; calls: unknown[][] }[] = [];
    mock.from
      .mockImplementationOnce(build)
      .mockImplementationOnce(build)
      .mockImplementationOnce(build);
    function build() {
      const record = { columns: "", calls: [] as unknown[][] };
      queries.push(record);
      const q: Record<string, unknown> = {};
      for (const method of ["eq", "gte", "lte", "is", "ilike", "in", "order"])
        q[method] = (...args: unknown[]) => {
          record.calls.push([method, ...args]);
          return q;
        };
      q.select = (columns: string) => {
        record.columns = columns;
        return q;
      };
      q.range = async (from: number, to: number) => {
        record.calls.push(["range", from, to]);
        return {
          error: null,
          count: 1004,
          data:
            record.columns === "importe::text,moneda"
              ? from === 0
                ? Array.from({ length: 1000 }, () => ({
                    importe: "0.10",
                    moneda: "EUR",
                  }))
                : [
                    { importe: "-0.20", moneda: "EUR" },
                    { importe: "0.00", moneda: "EUR" },
                    { importe: "1.00", moneda: "USD" },
                    { importe: "-2.01", moneda: "USD" },
                  ]
              : [{ id: "visible" }],
        };
      };
      return q;
    }
    const f = {
      from: "2026-01-01",
      to: "2026-12-31",
      account: "a",
      category: "__none",
      kind: "gasto",
      origin: "manual",
      search: "10%_",
      searchNote: "nota%",
      entity: "Banco",
      currency: "EUR",
    };
    const result = await api.movements("owner", f, 2, ["a"]);
    expect(result.totals).toEqual([
      {
        currency: "EUR",
        total: "99.80",
        positive: "100.00",
        negative: "-0.20",
      },
      { currency: "USD", total: "-1.01", positive: "1.00", negative: "-2.01" },
    ]);
    expect(result.rows).toEqual([{ id: "visible" }]);
    expect(result.count).toBe(1004);
    for (const q of queries) {
      expect(q.calls).toEqual(
        expect.arrayContaining([
          ["eq", "user_id", "owner"],
          ["gte", "fecha_valor", f.from],
          ["lte", "fecha_valor", f.to],
          ["eq", "cuenta_id", "a"],
          ["eq", "moneda", "EUR"],
          ["is", "categoria_id", null],
          ["eq", "tipo_movimiento", "gasto"],
          ["eq", "origen", "manual"],
          ["ilike", "concepto", "%10\\%\\_%"],
          ["ilike", "nota", "%nota\\%%"],
          ["in", "cuenta_id", ["a"]],
        ]),
      );
    }
    expect(queries[1].calls).toContainEqual(["range", 1000, 1999]);
    expect(queries[2].calls).toContainEqual(["range", 100, 149]);
  });
});
describe("Saldos de la cuenta en Movimientos", () => {
  it("suma el historial completo hasta el corte y obtiene el último real sin aplicar los filtros de la tabla", async () => {
    const calls: { table: string; parts: unknown[][] }[] = [];
    mock.from.mockImplementation((table: string) => {
      const record = { table, parts: [] as unknown[][] };
      calls.push(record);
      const q: Record<string, unknown> = {};
      q.select = (...args: unknown[]) => {
        record.parts.push(["select", ...args]);
        return q;
      };
      for (const method of ["eq", "gt", "lte", "order"])
        q[method] = (...args: unknown[]) => {
          record.parts.push([method, ...args]);
          return q;
        };
      q.range = async (from: number, to: number) => {
        record.parts.push(["range", from, to]);
        return {
          error: null,
          data:
            table === "fintin_saldos"
              ? [{ fecha_corte: "2026-01-15", saldo_real: "99.00" }]
              : from === 0
                ? Array.from({ length: 1000 }, (_, i) => ({
                    importe: "0.01",
                    fecha_valor: "2026-01-10",
                    fecha_operacion: i === 0 ? "2025-12-31" : "2026-01-10",
                  }))
                : [
                    {
                      importe: "-1.00",
                      fecha_valor: "2026-01-31",
                      fecha_operacion: "2026-02-01",
                    },
                    {
                      importe: "0.25",
                      fecha_valor: "2026-01-31",
                      fecha_operacion: "2025-12-31",
                    },
                  ],
        };
      };
      return q;
    });
    const result = await api.accountBalances(
      "owner",
      {
        id: "account",
        user_id: "owner",
        entidad: "Ficticia",
        nombre_producto: "Cuenta",
        tipo_producto: "Cuenta",
        moneda: "EUR",
        saldo_inicial: "100.00",
        fecha_saldo_inicial: "2025-12-31",
        activo: true,
      },
      "2026-01-31",
      "2026-01-20",
    );
    expect(result).toEqual({
      calculated: "109.25",
      crossMonth: "-0.75",
      real: "99.00",
      realDate: "2026-01-15",
    });
    expect(calls.map((q) => q.table)).toEqual([
      "fintin_movimientos",
      "fintin_movimientos",
      "fintin_saldos",
    ]);
    for (const q of calls) {
      expect(q.parts).toContainEqual(["eq", "user_id", "owner"]);
      expect(q.parts).toContainEqual(["eq", "cuenta_id", "account"]);
    }
    expect(calls[0].parts).toContainEqual(["gt", "fecha_valor", "2025-12-31"]);
    expect(calls[0].parts).toContainEqual(["lte", "fecha_valor", "2026-01-31"]);
    expect(calls[1].parts).toContainEqual(["range", 1000, 1999]);
    expect(calls[2].parts).toContainEqual(["lte", "fecha_corte", "2026-01-31"]);
    expect(calls[2].parts).toContainEqual([
      "order",
      "fecha_corte",
      { ascending: false },
    ]);
  });
});
