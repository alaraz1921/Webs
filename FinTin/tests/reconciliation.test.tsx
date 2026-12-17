// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  within,
  waitFor,
  act,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, afterEach, it, expect, vi } from "vitest";
import type { Account, Balance, Movement, Reconciliation } from "../src/types";
const api = vi.hoisted(() => ({
  list: vi.fn(),
  annual: vi.fn(),
  saveMonthlyControl: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("../src/api", () => api);
import { AccountsPage } from "../src/Dashboard";
const accounts: Account[] = ["a", "b", "c"].map((id) => ({
  id,
  user_id: "owner",
  nombre_producto: `Cuenta ficticia ${id}`,
  entidad: "Banco ficticio",
  tipo_producto: "Cuenta",
  moneda: "EUR",
  saldo_inicial: "0.00",
  fecha_saldo_inicial: "2025-12-31",
  activo: true,
}));
let closures: Reconciliation[];
let balances: Balance[];
const props = {
  uid: "owner",
  accounts,
  categories: [],
  aliases: [],
  reload: vi.fn(),
  year: 2026,
  currency: "EUR",
  account: "",
  open: vi.fn(),
  reconcile: true,
};
const movement = (
  id: string,
  cuenta_id: string,
  fecha_valor: string,
  fecha_operacion: string,
  importe: string,
): Movement => ({
  id,
  cuenta_id,
  fecha_valor,
  fecha_operacion,
  importe,
  moneda: "EUR",
  concepto: "Movimiento ficticio",
  tipo_movimiento: "no_computable",
  categoria_id: null,
  categoria_csv: "",
  nota: "",
  origen: "manual",
});

it("edita los importes de un mes y compara cada control con los movimientos de su moneda", async () => {
  const user = userEvent.setup();
  api.annual.mockResolvedValue([
    {
      ...movement("income", "a", "2026-01-10", "2026-02-01", "100.10"),
      tipo_movimiento: "ingreso",
    },
    {
      ...movement("expense", "b", "2026-01-11", "2026-01-11", "-20.10"),
      tipo_movimiento: "gasto",
    },
    {
      ...movement("usd", "c", "2026-01-12", "2026-01-12", "45.00"),
      moneda: "USD",
    },
  ]);
  api.saveMonthlyControl.mockResolvedValue(undefined);
  render(<AccountsPage {...props} account="a" />);

  const table = await screen.findByRole("table", {
    name: "Importes de control mensuales",
  });
  const grid = within(table);
  expect(grid.getAllByRole("columnheader")).toHaveLength(13);
  expect(grid.queryAllByRole("img")).toHaveLength(0);
  const edit = grid.getByRole("button", { name: /editar importes de enero/i });
  await user.click(edit);
  const dialog = within(
    screen.getByRole("dialog", { name: /importes de control de enero/i }),
  );
  await user.type(dialog.getByLabelText("Ingresos"), "100,10");
  await user.type(dialog.getByLabelText("Gastos"), "-20,10");
  await user.type(dialog.getByLabelText("Neto"), "81");
  await user.type(dialog.getByLabelText("No computable"), "0");
  await user.click(dialog.getByRole("button", { name: "Guardar" }));
  expect(api.saveMonthlyControl).toHaveBeenCalledWith("owner", 2026, "EUR", {
    mes: 1,
    ingreso: "100.10",
    gasto: "-20.10",
    balance: "81.00",
    no_computable: "0.00",
  });
  expect(
    grid.getAllByRole("img", { name: "Coincide con el importe de control" }),
  ).toHaveLength(3);
  expect(
    grid.getByRole("img", { name: "No coincide con el importe de control" }),
  ).toBeTruthy();
  await user.click(edit);
  expect(screen.getByRole("textbox", { name: "Neto" })).toHaveProperty(
    "value",
    "81,00",
  );
});
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
beforeEach(() => {
  vi.resetAllMocks();
  closures = [
    {
      cuenta_id: "a",
      fecha_cierre: "2026-01-31",
      moneda: "EUR",
      saldo_calculado: "10.00",
      saldo_real: "9.00",
      diferencia: "-1.00",
    },
    {
      cuenta_id: "b",
      fecha_cierre: "2026-01-31",
      moneda: "EUR",
      saldo_calculado: "2.00",
      saldo_real: null,
      diferencia: null,
    },
    {
      cuenta_id: "c",
      fecha_cierre: "2026-02-28",
      moneda: "EUR",
      saldo_calculado: "0.00",
      saldo_real: "0.00",
      diferencia: "0.00",
    },
    {
      cuenta_id: "a",
      fecha_cierre: "2026-03-31",
      moneda: "EUR",
      saldo_calculado: "9999999999999999.98",
      saldo_real: "9999999999999999.99",
      diferencia: "0.01",
    },
  ];
  balances = [
    {
      id: "balance-a",
      cuenta_id: "a",
      fecha_corte: "2026-01-31",
      saldo_real: "9.00",
      nota: "Anotación ficticia",
    },
    {
      id: "balance-c",
      cuenta_id: "c",
      fecha_corte: "2026-02-28",
      saldo_real: "0.00",
      nota: "",
    },
  ];
  api.list.mockImplementation(async (t) =>
    t === "saldos" ? balances : t === "v_conciliacion_mensual" ? closures : [],
  );
  api.annual.mockResolvedValue([]);
  api.save.mockResolvedValue(undefined);
});
afterEach(cleanup);
async function accountCell(row: number, month: number) {
  const t = await screen.findByRole("table", {
    name: "Saldos mensuales por cuenta",
  });
  return within(
    within(t).getAllByRole("row")[row].children[month] as HTMLElement,
  ).getByRole("button");
}
it("agrupa los saldos calculados por tipo en el último cierre y respeta el filtro de cuenta", async () => {
  const typedAccounts = accounts.map((a) => ({
    ...a,
    tipo_producto: a.id === "c" ? "Tarjeta de crédito" : "Cuenta",
  }));
  closures = [
    { ...closures[0], saldo_calculado: "1000.00" },
    { ...closures[0], fecha_cierre: "2026-02-28", saldo_calculado: "10.01" },
    { ...closures[1], fecha_cierre: "2026-02-28", saldo_calculado: "0.02" },
    { ...closures[2], saldo_calculado: "-3.00" },
  ];
  const { rerender } = render(
    <AccountsPage {...props} accounts={typedAccounts} reconcile={false} />,
  );
  const totals = await screen.findByRole("group", {
    name: "Totales de cuentas por tipo",
  });
  expect(totals.className).toContain("account-totals");
  const cards = within(totals).getAllByRole("article");
  expect(cards.map((card) => card.querySelector("span")?.textContent)).toEqual([
    "Cuenta",
    "Tarjeta de crédito",
    "Total cuentas",
  ]);
  expect(cards[0].textContent).toContain("10,03 €");
  expect(cards[1].textContent).toContain("-3,00 €");
  expect(cards[2].textContent).toContain("7,03 €");
  expect(cards[2].textContent).toContain(
    "28-02-2026 · 3 de 3 cuentas con cierre",
  );
  rerender(
    <AccountsPage
      {...props}
      accounts={typedAccounts}
      account="a"
      reconcile={false}
    />,
  );
  expect(within(totals).getAllByRole("article")).toHaveLength(2);
  expect(totals.textContent).toContain("10,01 €");
  expect(totals.textContent).not.toContain("7,03 €");
});
it("marca en amarillo solo los meses cuya diferencia coincide con los movimientos entre meses de la cuenta", async () => {
  closures[2] = {
    ...closures[2],
    saldo_real: "1.00",
    diferencia: "1.00",
  };
  api.annual.mockResolvedValue([
    movement("cross-a", "a", "2026-01-31", "2026-02-01", "1.00"),
    movement("same-a", "a", "2026-01-10", "2026-01-11", "9.00"),
    movement("other-b", "b", "2026-01-31", "2026-02-01", "1.00"),
    movement("cross-c", "c", "2026-02-01", "2026-01-31", "-1.00"),
  ]);
  render(<AccountsPage {...props} reconcile={false} />);
  const table = await screen.findByRole("table", {
    name: "Saldos mensuales por cuenta",
  });
  const rows = within(table).getAllByRole("row");
  expect(rows[1].children[1].className).toBe("balance-explained");
  expect(
    within(rows[1].children[1] as HTMLElement).getByRole("button").title,
  ).toContain("Diferencia explicada por movimientos entre meses: 1,00 EUR");
  expect(rows[1].children[3].className).toBe("balance-mismatch");
  expect(rows[2].children[1].className).toBe("");
  expect(rows[3].children[2].className).toBe("balance-explained");
  expect(table.parentElement?.parentElement?.textContent).toContain(
    "Amarillo: la diferencia coincide con los movimientos",
  );
});
it("abre el menú de Cuentas, navega con teclado y filtra movimientos por el mes de la celda", async () => {
  render(<AccountsPage {...props} reconcile={false} />);
  const u = userEvent.setup(),
    cell = await accountCell(1, 1);
  await u.click(cell);
  expect(cell.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(
    screen.getByRole("menuitem", { name: "Ver movimientos" }),
  );
  await u.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(
    screen.getByRole("menuitem", { name: "Saldo real" }),
  );
  await u.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(cell);
  await u.keyboard("{Enter}");
  await u.click(screen.getByRole("menuitem", { name: "Ver movimientos" }));
  expect(props.open).toHaveBeenCalledWith({ account: "a", month: 1 });
  expect(screen.queryByRole("menu")).toBeNull();
  await u.click(cell);
  await u.click(document.body);
  expect(screen.queryByRole("menu")).toBeNull();
});
it("abre el mismo modal desde Cuentas para altas, ediciones y meses sin cierre calculado", async () => {
  balances.push({
    id: "balance-dec",
    cuenta_id: "b",
    fecha_corte: "2026-12-31",
    saldo_real: "11.00",
    nota: "Saldo futuro ficticio",
  });
  render(<AccountsPage {...props} reconcile={false} />);
  const u = userEvent.setup();
  const pendingCell = await accountCell(2, 1);
  await u.click(pendingCell);
  await u.click(screen.getByRole("menuitem", { name: "Saldo real" }));
  let d = screen.getByRole("dialog", { name: "Anotar saldo real" });
  expect(document.activeElement).toBe(within(d).getByLabelText("Saldo real"));
  expect(
    (within(d).getByLabelText("Cuenta") as HTMLInputElement).value,
  ).toContain("Cuenta ficticia b");
  expect(
    (within(d).getByLabelText("Fecha de corte") as HTMLInputElement).value,
  ).toBe("2026-01-31");
  expect(
    (within(d).getByLabelText("Saldo real") as HTMLInputElement).value,
  ).toBe("");
  await u.click(within(d).getByRole("button", { name: "Cancelar" }));
  expect(document.activeElement).toBe(pendingCell);
  await u.click(await accountCell(1, 1));
  await u.click(screen.getByRole("menuitem", { name: "Saldo real" }));
  d = screen.getByRole("dialog", { name: "Editar saldo real" });
  const accountAmount = within(d).getByLabelText(
    "Saldo real",
  ) as HTMLInputElement;
  expect(document.activeElement).toBe(accountAmount);
  expect([accountAmount.selectionStart, accountAmount.selectionEnd]).toEqual([
    0,
    accountAmount.value.length,
  ]);
  expect(
    (within(d).getByLabelText("Saldo real") as HTMLInputElement).value,
  ).toBe("9,00");
  expect((within(d).getByLabelText("Nota") as HTMLInputElement).value).toBe(
    "Anotación ficticia",
  );
  await u.click(within(d).getByRole("button", { name: "Cancelar" }));
  await u.click(await accountCell(2, 12));
  await u.click(screen.getByRole("menuitem", { name: "Saldo real" }));
  d = screen.getByRole("dialog", { name: "Editar saldo real" });
  expect(
    (within(d).getByLabelText("Fecha de corte") as HTMLInputElement).value,
  ).toBe("2026-12-31");
  expect(
    (within(d).getByLabelText("Saldo real") as HTMLInputElement).value,
  ).toBe("11,00");
  expect(api.save).not.toHaveBeenCalled();
});
async function table() {
  return screen.findByRole("table", { name: "Conciliación" });
}
it("mantiene el cuadrante montado y su scroll mientras se refresca un saldo guardado", async () => {
  let finish!: (rows: Reconciliation[]) => void;
  const pending = new Promise<Reconciliation[]>((resolve) => {
    finish = resolve;
  });
  let refreshing = false;
  api.list.mockImplementation(async (t) =>
    t === "saldos" ? balances : refreshing ? pending : closures,
  );
  api.save.mockImplementation(async () => {
    refreshing = true;
  });
  render(<AccountsPage {...props} reconcile={false} />);
  const u = userEvent.setup(),
    cell = await accountCell(2, 1);
  const t = screen.getByRole("table", { name: "Saldos mensuales por cuenta" });
  const wrapper = t.parentElement!;
  wrapper.scrollLeft = 320;
  await u.click(cell);
  await u.click(screen.getByRole("menuitem", { name: "Saldo real" }));
  const d = screen.getByRole("dialog", { name: "Anotar saldo real" });
  await u.type(within(d).getByLabelText("Saldo real"), "2,00");
  await u.click(within(d).getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(api.list).toHaveBeenCalledTimes(4));
  expect(
    screen.getByRole("table", { name: "Saldos mensuales por cuenta" }),
  ).toBe(t);
  expect(screen.queryByText("Cargando cierres…")).toBeNull();
  expect(wrapper.scrollLeft).toBe(320);
  await act(async () => {
    finish(
      closures.map((r) =>
        r.cuenta_id === "b"
          ? { ...r, saldo_real: "2.00", diferencia: "0.00" }
          : r,
      ),
    );
  });
  await within(t).findByText("Real 2,00");
  expect(wrapper.scrollLeft).toBe(320);
  expect(t.isConnected).toBe(true);
});
it("alinea importes y combina mes y estado, distinguiendo pendiente, cero y un céntimo", async () => {
  render(<AccountsPage {...props} />);
  const u = userEvent.setup(),
    t = await table();
  for (const name of ["Calculado", "Real", "Diferencia (real − calculado)"])
    expect(
      within(t)
        .getByRole("columnheader", { name })
        .classList.contains("numeric"),
    ).toBe(true);
  const month = screen.getByLabelText("Mes de cierre"),
    status = screen.getByLabelText("Estado de conciliación");
  await u.selectOptions(status, "different");
  expect(within(t).getAllByRole("row")).toHaveLength(3);
  await u.selectOptions(month, "3");
  expect(within(t).getAllByRole("row")).toHaveLength(2);
  expect(
    within(t).getByText("0,01 €").closest("td")?.classList.contains("numeric"),
  ).toBe(true);
  await u.selectOptions(month, "");
  await u.selectOptions(status, "matched");
  expect(within(t).getAllByRole("row")).toHaveLength(2);
  expect(within(t).getByText("Cuenta ficticia c")).toBeTruthy();
  await u.selectOptions(month, "1");
  expect(
    screen.getByText("No hay cierres para los filtros seleccionados."),
  ).toBeTruthy();
  await u.selectOptions(status, "pending");
  expect(within(t).getByText("Cuenta ficticia b")).toBeTruthy();
  expect(within(t).getAllByRole("row")).toHaveLength(2);
});
it("abre el alta desde Sin saldo real con cuenta y cierre fijos, guarda y refresca sin perder filtros", async () => {
  render(<AccountsPage {...props} />);
  const u = userEvent.setup(),
    t = await table();
  await u.selectOptions(screen.getByLabelText("Mes de cierre"), "1");
  await u.selectOptions(
    screen.getByLabelText("Estado de conciliación"),
    "pending",
  );
  const trigger = within(t).getByRole("button", { name: "Sin saldo real" });
  await u.click(trigger);
  let d = screen.getByRole("dialog", { name: "Anotar saldo real" });
  expect(
    (within(d).getByLabelText("Cuenta") as HTMLInputElement).value,
  ).toContain("Cuenta ficticia b");
  expect(
    (within(d).getByLabelText("Fecha de corte") as HTMLInputElement).value,
  ).toBe("2026-01-31");
  expect(
    (within(d).getByLabelText("Fecha de corte") as HTMLInputElement).readOnly,
  ).toBe(true);
  await u.click(within(d).getByRole("button", { name: "Cancelar" }));
  expect(api.save).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(trigger);
  await u.click(trigger);
  d = screen.getByRole("dialog", { name: "Anotar saldo real" });
  await u.type(within(d).getByLabelText("Saldo real"), "2,00");
  await u.type(within(d).getByLabelText("Nota"), "Comprobado ficticio");
  api.save.mockImplementation(async () => {
    balances = [
      ...balances,
      {
        id: "balance-b",
        cuenta_id: "b",
        fecha_corte: "2026-01-31",
        saldo_real: "2.00",
        nota: "Comprobado ficticio",
      },
    ];
    closures = closures.map((r) =>
      r.cuenta_id === "b"
        ? { ...r, saldo_real: "2.00", diferencia: "0.00" }
        : r,
    );
  });
  await u.click(within(d).getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.save).toHaveBeenCalledWith(
    "saldos",
    "owner",
    {
      cuenta_id: "b",
      fecha_corte: "2026-01-31",
      saldo_real: "2.00",
      nota: "Comprobado ficticio",
    },
    undefined,
  );
  await screen.findByText("No hay cierres para los filtros seleccionados.");
  expect(
    (screen.getByLabelText("Mes de cierre") as HTMLSelectElement).value,
  ).toBe("1");
  expect(
    (screen.getByLabelText("Estado de conciliación") as HTMLSelectElement)
      .value,
  ).toBe("pending");
});
it("edita el saldo existente mediante su id y conserva Revisar junto a Editar", async () => {
  render(<AccountsPage {...props} />);
  const u = userEvent.setup(),
    t = await table();
  const row = within(t).getAllByRole("row")[1];
  await u.click(within(row).getByRole("button", { name: "Revisar" }));
  expect(props.open).toHaveBeenCalledWith({
    account: "a",
    through: "2026-01-31",
  });
  await u.click(within(row).getByRole("button", { name: "Editar" }));
  const d = screen.getByRole("dialog", { name: "Editar saldo real" });
  const closingAmount = within(d).getByLabelText(
    "Saldo real",
  ) as HTMLInputElement;
  expect(document.activeElement).toBe(closingAmount);
  expect([closingAmount.selectionStart, closingAmount.selectionEnd]).toEqual([
    0,
    closingAmount.value.length,
  ]);
  expect(
    (within(d).getByLabelText("Saldo real") as HTMLInputElement).value,
  ).toBe("9,00");
  expect((within(d).getByLabelText("Nota") as HTMLInputElement).value).toBe(
    "Anotación ficticia",
  );
  await u.clear(within(d).getByLabelText("Saldo real"));
  await u.type(within(d).getByLabelText("Saldo real"), "-1.234,56");
  await u.click(within(d).getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.save).toHaveBeenCalledWith(
    "saldos",
    "owner",
    {
      cuenta_id: "a",
      fecha_corte: "2026-01-31",
      saldo_real: "-1234.56",
      nota: "Anotación ficticia",
    },
    "balance-a",
  );
});
it("mantiene el modal y el valor introducido si falla guardar", async () => {
  api.save.mockRejectedValue(new Error("Fallo ficticio al guardar"));
  render(<AccountsPage {...props} />);
  const u = userEvent.setup(),
    t = await table();
  await u.click(within(t).getByRole("button", { name: "Sin saldo real" }));
  const d = screen.getByRole("dialog", { name: "Anotar saldo real" });
  await u.type(within(d).getByLabelText("Saldo real"), "1,23");
  await u.click(within(d).getByRole("button", { name: "Guardar" }));
  expect(await within(d).findByRole("alert")).toHaveProperty(
    "textContent",
    "Fallo ficticio al guardar",
  );
  expect(
    (within(d).getByLabelText("Saldo real") as HTMLInputElement).value,
  ).toBe("1,23");
});
