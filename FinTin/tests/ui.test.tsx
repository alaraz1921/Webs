// @vitest-environment jsdom
import { afterEach, beforeAll, describe, it, expect, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  waitFor,
  within,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { Account, Category, Movement } from "../src/types";
const api = vi.hoisted(() => ({
  save: vi.fn(),
  remove: vi.fn(),
  movements: vi.fn(),
  movementsForPrint: vi.fn(),
  accountBalances: vi.fn(),
}));
vi.mock("../src/api", () => api);
import { Settings } from "../src/Settings";
import { MovementPage, filtersFor } from "../src/Movements";
import { decimalComma } from "../src/amount-input";
const account: Account = {
  id: "account",
  user_id: "owner",
  entidad: "Banco ficticio",
  nombre_producto: "Cuenta ficticia",
  tipo_producto: "Cuenta",
  moneda: "EUR",
  saldo_inicial: "100.00",
  fecha_saldo_inicial: "2025-12-31",
  activo: true,
};
const category: Category = {
  id: "category",
  user_id: "owner",
  nombre: "Prueba",
  tipo_movimiento: "gasto",
};
const common = {
  uid: "owner",
  accounts: [account],
  categories: [category],
  aliases: [],
  reload: vi.fn().mockResolvedValue(undefined),
};
it("ordena los filtros y sus opciones y actualiza las sumas al filtrar", async () => {
  api.movements.mockResolvedValueOnce({
    rows: [],
    count: 70,
    totals: [
      {
        currency: "EUR",
        total: "20.10",
        positive: "30.20",
        negative: "-10.10",
      },
    ],
  });
  const props = {
    ...common,
    filters: filtersFor(2026),
    setFilters: vi.fn(),
    accounts: [
      { ...account, id: "z", nombre_producto: "Zeta", entidad: "Zeta" },
      { ...account, id: "a", nombre_producto: "Álamo", entidad: "Álamo" },
    ],
    categories: [
      { ...category, id: "z", nombre: "Zeta" },
      { ...category, id: "a", nombre: "Álamo" },
    ],
  };
  const view = render(<MovementPage {...props} />);
  expect(
    [...view.container.querySelectorAll(".filters .field > span")].map(
      (e) => e.textContent,
    ),
  ).toEqual([
    "Desde",
    "Hasta",
    "Concepto",
    "Origen",
    "Tipo",
    "Categoría",
    "Entidad",
    "Cuenta",
    "Moneda",
    "Notas",
  ]);
  for (const label of ["Entidad", "Cuenta"])
    expect(
      within(screen.getByLabelText(label))
        .getAllByRole("option")
        .map((e) => e.textContent),
    ).toEqual(["Todas", "Álamo", "Zeta"]);
  expect(
    within(screen.getByLabelText("Categoría"))
      .getAllByRole("option")
      .map((e) => e.textContent),
  ).toEqual(["Todas", "Sin categoría", "Álamo", "Zeta"]);
  let totals = await screen.findByRole("region", {
    name: "Totales de movimientos filtrados",
  });
  expect(totals.textContent).toContain("20,10 €");
  expect(totals.textContent).toContain("30,20 €");
  expect(totals.textContent).toContain("-10,10 €");
  const u = userEvent.setup();
  await u.selectOptions(screen.getByLabelText("Origen"), "manual");
  expect(props.setFilters).toHaveBeenLastCalledWith({
    ...props.filters,
    origin: "manual",
  });
  api.movements.mockResolvedValueOnce({ rows: [], count: 0, totals: [] });
  view.rerender(
    <MovementPage
      {...props}
      filters={{ ...props.filters, origin: "manual" }}
    />,
  );
  await screen.findByText("No hay movimientos para estos filtros.");
  totals = screen.getByRole("region", {
    name: "Totales de movimientos filtrados",
  });
  expect(within(totals).getAllByText("0,00 €")).toHaveLength(3);
  expect(totals.textContent).not.toContain("20,10 €");
});
it("limita categorías por tipo y cuentas por entidad sin conservar selecciones incompatibles", async () => {
  api.movements.mockResolvedValue({ rows: [], count: 0, totals: [] });
  api.accountBalances.mockResolvedValue({
    calculated: "0.00",
    crossMonth: "0.00",
    real: null,
    realDate: null,
  });
  const accounts = [
    { ...account, id: "a1", entidad: "Banco A", nombre_producto: "A uno" },
    { ...account, id: "a2", entidad: "Banco A", nombre_producto: "A dos" },
    { ...account, id: "b1", entidad: "Banco B", nombre_producto: "B uno" },
  ];
  const categories: Category[] = [
    { ...category, id: "income", nombre: "Sueldo", tipo_movimiento: "ingreso" },
    { ...category, id: "expense", nombre: "Casa", tipo_movimiento: "gasto" },
    {
      ...category,
      id: "other",
      nombre: "Traspaso",
      tipo_movimiento: "no_computable",
    },
  ];
  function FilterHarness() {
    const [filters, setFilters] = useState(filtersFor(2026));
    return (
      <MovementPage
        {...common}
        accounts={accounts}
        categories={categories}
        filters={filters}
        setFilters={setFilters}
      />
    );
  }
  render(<FilterHarness />);
  const u = userEvent.setup();
  const values = (label: string) =>
    within(screen.getByLabelText(label))
      .getAllByRole("option")
      .map((option) => option.getAttribute("value"));
  await u.selectOptions(screen.getByLabelText("Tipo"), "ingreso");
  expect(values("Categoría")).toEqual(["", "__none", "income"]);
  await u.selectOptions(screen.getByLabelText("Categoría"), "income");
  await u.selectOptions(screen.getByLabelText("Tipo"), "gasto");
  expect((screen.getByLabelText("Categoría") as HTMLSelectElement).value).toBe(
    "",
  );
  expect(values("Categoría")).toEqual(["", "__none", "expense"]);
  await u.selectOptions(screen.getByLabelText("Entidad"), "Banco A");
  expect(values("Cuenta")).toEqual(["", "a2", "a1"]);
  await u.selectOptions(screen.getByLabelText("Cuenta"), "a1");
  await u.selectOptions(screen.getByLabelText("Entidad"), "Banco B");
  expect((screen.getByLabelText("Cuenta") as HTMLSelectElement).value).toBe("");
  expect(values("Cuenta")).toEqual(["", "b1"]);
  await waitFor(() =>
    expect(api.movements.mock.lastCall?.[1]).toMatchObject({
      kind: "gasto",
      category: "",
      entity: "Banco B",
      account: "",
    }),
  );
});
it("imprime todos los movimientos del filtro y limpia el informe tras cerrar el diálogo", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  api.movements.mockResolvedValue({ rows: [], count: 0, totals: [] });
  api.movementsForPrint.mockResolvedValue([
    {
      id: "first",
      cuenta_id: account.id,
      fecha_valor: "2026-02-01",
      fecha_operacion: "2026-01-31",
      importe: "12.34",
      moneda: "EUR",
      concepto: "Apunte ficticio",
      tipo_movimiento: "ingreso",
      categoria_id: null,
      categoria_csv: "",
      nota: "",
      origen: "csv",
    } satisfies Movement,
  ]);
  const filters = {
    ...filtersFor(2026),
    search: "ficticio",
    searchNote: "recordatorio",
  };
  render(<MovementPage {...common} filters={filters} setFilters={vi.fn()} />);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Imprimir" }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  expect(api.movementsForPrint.mock.calls[0][1]).toEqual(filters);
  const report = document.querySelector(".movement-print-report")!;
  expect(
    report.querySelector(".print-title img")?.getAttribute("src"),
  ).toContain("fintin-logo.png");
  expect(report.textContent).toContain("Concepto: ficticio");
  expect(report.textContent).toContain("Notas: recordatorio");
  expect(report.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(report.textContent).toContain("12,34 €");
  window.dispatchEvent(new Event("afterprint"));
  await waitFor(() =>
    expect(document.querySelector(".movement-print-report")).toBeNull(),
  );
});
it("muestra ambos saldos de la cuenta y distingue las dos fechas", async () => {
  api.movements.mockResolvedValue({
    rows: [
      {
        id: "movement",
        cuenta_id: account.id,
        fecha_valor: "2026-01-31",
        fecha_operacion: "2026-01-30",
        importe: "10.00",
        moneda: "EUR",
        concepto: "Apunte ficticio",
        tipo_movimiento: "ingreso",
        categoria_id: null,
        categoria_csv: "",
        nota: "",
        origen: "manual",
      } satisfies Movement,
    ],
    count: 1,
    totals: [
      { currency: "EUR", total: "10.00", positive: "10.00", negative: "0.00" },
    ],
  });
  api.accountBalances.mockResolvedValue({
    calculated: "110.00",
    crossMonth: "-0.50",
    real: "109.50",
    realDate: "2026-01-15",
  });
  render(
    <MovementPage
      {...common}
      filters={{ ...filtersFor(2026), account: account.id, to: "2026-01-31" }}
      setFilters={vi.fn()}
    />,
  );
  const totals = await screen.findByRole("region", {
    name: "Totales de movimientos filtrados",
  });
  expect(totals.textContent).toContain("Saldo calculado · 31-01-2026");
  expect(totals.textContent).toContain("110,00 €");
  expect(totals.textContent).toContain("Suma movimientos");
  expect(totals.textContent).toContain("-0,50 €");
  expect(totals.textContent).toContain("Mes valor <> Mes operación");
  expect(
    [...totals.querySelectorAll(".movement-total-row > div > span")].map(
      (element) => element.textContent,
    ),
  ).toEqual([
    "Total",
    "Positivos",
    "Negativos",
    "Saldo calculado · 31-01-2026",
    "Suma movimientos",
    "Saldo real · 15-01-2026",
  ]);
  expect(totals.textContent).toContain("Saldo real · 15-01-2026");
  expect(totals.textContent).toContain("109,50 €");
  expect(api.accountBalances).toHaveBeenCalledWith(
    "owner",
    account,
    "2026-01-31",
    "2026-01-01",
  );
  const row = screen.getByText("Apunte ficticio").closest("tr")!;
  expect(row.children[0].textContent).toBe("31-01-2026");
  expect(row.querySelector("td.numeric")?.textContent).toBe("10,00 €");
  expect(row.children[1].querySelector("strong")?.textContent).toBe(
    "30-01-2026",
  );
});
it.each([
  { calculated: "100.00", real: "100.0" },
  { calculated: "100.00", real: null },
])(
  "oculta la suma entre meses si los saldos coinciden o no hay real: %j",
  async (balance) => {
    api.movements.mockResolvedValue({ rows: [], count: 0, totals: [] });
    api.accountBalances.mockResolvedValue({
      ...balance,
      crossMonth: "12.00",
      realDate: null,
    });
    render(
      <MovementPage
        {...common}
        filters={{ ...filtersFor(2026), account: account.id }}
        setFilters={vi.fn()}
      />,
    );
    const totals = await screen.findByRole("region", {
      name: "Totales de movimientos filtrados",
    });
    expect(totals.textContent).toContain("Saldo calculado");
    expect(totals.textContent).not.toContain("Suma movimientos");
  },
);
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

it("ordena Movimientos desde las cabeceras en ambos sentidos y vuelve a la primera página", async () => {
  api.movements.mockResolvedValue({ rows: [], count: 101, totals: [] });
  render(
    <MovementPage
      {...common}
      filters={filtersFor(2026)}
      setFilters={vi.fn()}
    />,
  );
  const u = userEvent.setup();
  await screen.findByText(/101 movimientos · página 1/);
  await u.click(screen.getByRole("button", { name: "Siguiente" }));
  await screen.findByText(/101 movimientos · página 2/);
  await u.click(screen.getByRole("button", { name: "Importe" }));
  await screen.findByText(/101 movimientos · página 1/);
  expect(api.movements.mock.lastCall?.[4]).toEqual({
    key: "amount",
    direction: "asc",
  });
  expect(
    screen
      .getByRole("button", { name: "Importe" })
      .closest("th")
      ?.getAttribute("aria-sort"),
  ).toBe("ascending");
  await u.click(screen.getByRole("button", { name: "Importe" }));
  await screen.findByText(/101 movimientos · página 1/);
  expect(api.movements.mock.lastCall?.[4]).toEqual({
    key: "amount",
    direction: "desc",
  });
  for (const label of [
    "Fecha valor",
    "Fecha operación",
    "Concepto",
    "Cuenta de origen (CSV)",
    "Cuenta de destino",
    "Categoría",
    "Origen",
  ])
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: "Importe" })
      .closest("th")
      ?.getAttribute("aria-sort"),
  ).toBe("descending");
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
describe("Operaciones de interfaz", () => {
  it("usa coma decimal del teclado numérico respetando selección, cursor y punto de miles", async () => {
    render(
      <input
        aria-label="Importe ficticio"
        defaultValue="1234"
        onKeyDown={decimalComma}
      />,
    );
    const input = screen.getByLabelText("Importe ficticio") as HTMLInputElement;
    input.setSelectionRange(2, 2);
    expect(
      fireEvent.keyDown(input, {
        key: ".",
        code: "NumpadDecimal",
        location: 3,
      }),
    ).toBe(false);
    expect(input.value).toBe("12,34");
    expect(input.selectionStart).toBe(3);
    input.setSelectionRange(2, 5);
    fireEvent.keyDown(input, { key: "Decimal", location: 3 });
    expect(input.value).toBe("12,");
    expect(fireEvent.keyDown(input, { key: ".", code: "Period" })).toBe(true);
    expect(
      fireEvent.keyDown(input, {
        key: "Delete",
        code: "NumpadDecimal",
        location: 3,
      }),
    ).toBe(true);
    const u = userEvent.setup();
    await u.clear(input);
    await u.type(input, "1.234,56");
    expect(input.value).toBe("1.234,56");
  });
  it("crea una cuenta con decimal exacto y propietario explícito", async () => {
    api.save.mockResolvedValue(undefined);
    const u = userEvent.setup();
    render(<Settings {...common} accounts={[]} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await u.click(screen.getAllByRole("button", { name: "Nueva" })[0]);
    await u.type(screen.getByLabelText("Entidad"), "Banco sintético");
    await u.type(screen.getByLabelText("Nombre de producto"), "Nueva cuenta");
    await u.clear(screen.getByLabelText("Saldo inicial"));
    await u.type(screen.getByLabelText("Saldo inicial"), "1.234,56");
    await u.type(
      screen.getByLabelText("Fecha del saldo inicial"),
      "2025-12-31",
    );
    await u.click(screen.getAllByRole("button", { name: "Guardar" })[0]);
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        "cuentas",
        "owner",
        expect.objectContaining({
          saldo_inicial: "1234.56",
          fecha_saldo_inicial: "2025-12-31",
        }),
        undefined,
      ),
    );
  });
  it("muestra saldos en la tabla y permite cancelar sin guardar y volver a un alta vacía", async () => {
    const u = userEvent.setup();
    render(<Settings {...common} />);
    expect(
      screen.getByRole("table", { name: "Cuentas y saldos" }).textContent,
    ).toContain("100,00 €");
    const accountTable = screen.getByRole("table", {
      name: "Cuentas y saldos",
    });
    expect(
      within(accountTable)
        .getByRole("columnheader", { name: "Saldo inicial" })
        .classList.contains("numeric"),
    ).toBe(true);
    expect(
      within(accountTable)
        .getByText("100,00 €")
        .closest("td")
        ?.classList.contains("numeric"),
    ).toBe(true);
    expect(screen.getByText("31/12/2025")).toBeTruthy();
    expect(screen.queryByLabelText("Saldo inicial")).toBeNull();
    const editButton = screen.getByRole("button", {
      name: "Editar cuenta Cuenta ficticia",
    });
    await u.click(editButton);
    const dialog = screen.getByRole("dialog", { name: "Editar cuenta" });
    expect(
      (within(dialog).getByLabelText("Saldo inicial") as HTMLInputElement)
        .value,
    ).toBe("100,00");
    await u.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(editButton);
    expect(api.save).not.toHaveBeenCalled();
    await u.click(screen.getAllByRole("button", { name: "Nueva" })[0]);
    expect((screen.getByLabelText("Entidad") as HTMLInputElement).value).toBe(
      "",
    );
  });
  it("edita categoría en modal conservando id y propietario y cierra al guardar", async () => {
    api.save.mockResolvedValue(undefined);
    const u = userEvent.setup();
    render(<Settings {...common} />);
    await u.click(
      screen.getByRole("button", { name: "Editar categoría Prueba" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Editar categoría" }),
    ).toBeTruthy();
    expect((screen.getByLabelText("Tipo") as HTMLSelectElement).value).toBe(
      "gasto",
    );
    await u.clear(screen.getByLabelText("Nombre"));
    await u.type(screen.getByLabelText("Nombre"), "Hogar ficticio");
    await u.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        "categorias",
        "owner",
        { nombre: "Hogar ficticio", tipo_movimiento: "gasto" },
        "category",
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("abre altas y edición de alias con la cuenta de destino correcta", async () => {
    api.save.mockResolvedValue(undefined);
    const u = userEvent.setup();
    render(
      <Settings
        {...common}
        aliases={[
          {
            id: "alias",
            user_id: "owner",
            cuenta_id: "account",
            entidad_csv: "Banco CSV",
            nombre_producto_csv: "Producto CSV",
            tipo_producto_csv: "Cuenta",
          },
        ]}
      />,
    );
    await u.click(screen.getAllByRole("button", { name: "Nueva" })[2]);
    expect(screen.getByRole("dialog", { name: "Nuevo alias" })).toBeTruthy();
    expect(
      (screen.getByLabelText("Entidad CSV") as HTMLInputElement).value,
    ).toBe("");
    await u.click(screen.getByRole("button", { name: "Cerrar ventana" }));
    await u.click(
      screen.getByRole("button", {
        name: "Editar alias Banco CSV Producto CSV",
      }),
    );
    expect(
      (screen.getByLabelText("Entidad CSV") as HTMLInputElement).value,
    ).toBe("Banco CSV");
    expect(
      (screen.getByLabelText("Cuenta de destino") as HTMLSelectElement).value,
    ).toBe("account");
    await u.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        "cuenta_aliases",
        "owner",
        {
          entidad_csv: "Banco CSV",
          nombre_producto_csv: "Producto CSV",
          tipo_producto_csv: "Cuenta",
          cuenta_id: "account",
        },
        "alias",
      ),
    );
  });
  it("muestra CSV de solo lectura y ofrece edición solo al manual", async () => {
    const r: Movement = {
      id: "csv",
      cuenta_id: "account",
      fecha_valor: "2026-01-02",
      fecha_operacion: "2026-01-02",
      importe: "-10.00",
      moneda: "EUR",
      concepto: "Compra sintética",
      tipo_movimiento: "gasto",
      categoria_id: "category",
      categoria_csv: "",
      nota: "",
      origen: "csv",
    };
    api.movements.mockResolvedValue({
      rows: [r, { ...r, id: "manual", origen: "manual" }],
      count: 2,
    });
    render(
      <MovementPage
        {...common}
        filters={filtersFor(2026)}
        setFilters={vi.fn()}
      />,
    );
    await screen.findByText("CSV · solo lectura");
    expect(screen.getAllByText("02-01-2026")).toHaveLength(4);
    expect(screen.queryByText("2026-01-02")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Editar" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Eliminar" })).toHaveLength(1);
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Editar" }));
    await u.clear(screen.getByLabelText("Importe con signo"));
    await u.type(screen.getByLabelText("Importe con signo"), "-12,34");
    await u.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        "movimientos",
        "owner",
        expect.objectContaining({
          origen: "manual",
          importe: "-12.34",
          moneda: "EUR",
        }),
        "manual",
      ),
    );
  });
  it("expone los fallos de Supabase sin afirmar que se guardó", async () => {
    api.save.mockRejectedValue(new Error("Cuenta inválida"));
    const u = userEvent.setup();
    render(<Settings {...common} />);
    await u.click(screen.getAllByRole("button", { name: "Nueva" })[1]);
    await u.type(screen.getByLabelText("Nombre"), "Duplicada");
    await u.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Cuenta inválida",
    );
  });
});
