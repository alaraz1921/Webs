// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("../src/api", () => api);
import { FinancingPage } from "../src/Financing";
import type { Payment } from "../src/contracts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockDialog() {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
}

it("registra un pago en la compra elegida y actualiza sus importes y cuotas", async () => {
  mockDialog();
  const payments: Payment[] = [];
  api.list.mockImplementation(async (table) =>
    table === "financiaciones"
      ? [
          {
            id: "a",
            nombre: "Compra A",
            notas: "",
            importe_compra: "300.00",
            total_cuotas: 3,
          },
          {
            id: "b",
            nombre: "Compra B",
            notas: "",
            importe_compra: "100.00",
            total_cuotas: 2,
          },
        ]
      : [...payments],
  );
  api.save.mockImplementation(async (_, __, payment) => {
    payments.push({ id: `p${payments.length + 1}`, ...payment });
  });
  const user = userEvent.setup();
  render(<FinancingPage uid="owner" />);
  const purchase = (
    await screen.findByRole("rowheader", { name: "Compra B" })
  ).closest("tr")!;
  await user.click(within(purchase).getByRole("cell", { name: "0,00 €" }));
  await user.click(screen.getByRole("button", { name: "Registrar pago" }));
  const dialog = screen.getByRole("dialog", { name: "Registrar pago" });
  await user.type(within(dialog).getByLabelText("Fecha"), "2026-11-26");
  await user.type(within(dialog).getByLabelText("Importe (€)"), "40,50");
  await user.type(within(dialog).getByLabelText("Nota"), "Primera cuota");
  await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
  expect(
    await screen.findByRole("cell", { name: "Primera cuota" }),
  ).toBeTruthy();
  expect(payments[0].financiacion_id).toBe("b");
  const updated = screen
    .getByRole("rowheader", { name: "Compra B" })
    .closest("tr")!;
  expect(
    within(updated)
      .getAllByRole("cell")
      .slice(4, 8)
      .map((c) => c.textContent),
  ).toEqual(["40,50 €", "59,50 €", "2", "1"]);
  const detail = screen
    .getByRole("heading", { name: "Detalle de Compra B" })
    .closest("section")!;
  expect(
    within(detail)
      .getAllByRole("article")
      .map((card) => card.textContent),
  ).toEqual([
    "Total de la financiación100,00 €",
    "Importe pagado40,50 €",
    "Importe pendiente59,50 €",
    "Cuotas totales2",
    "Pagos realizados1",
    "Cuotas pendientes1",
  ]);
  await user.click(screen.getByRole("button", { name: "Registrar pago" }));
  const adjustment = within(
    screen.getByRole("dialog", { name: "Registrar pago" }),
  );
  await user.type(adjustment.getByLabelText("Fecha"), "2026-12-01");
  await user.type(adjustment.getByLabelText("Importe (€)"), "-15,25");
  await user.type(adjustment.getByLabelText("Nota"), "Ajuste por devolución");
  await user.click(adjustment.getByRole("button", { name: "Guardar" }));
  expect(
    await screen.findByRole("cell", { name: "Ajuste por devolución" }),
  ).toBeTruthy();
  expect(payments[1].importe).toBe("-15.25");
  expect(within(updated).getByRole("cell", { name: "25,25 €" })).toBeTruthy();
  expect(within(updated).getByRole("cell", { name: "74,75 €" })).toBeTruthy();
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  await user.click(within(detail).getByRole("button", { name: "Imprimir" }));
  expect(print).toHaveBeenCalledOnce();
  expect(detail.closest(".print-exclude")).toBeNull();
  expect(updated.closest(".print-exclude")).toBeTruthy();
  const printedPayments = screen.getByRole("table", {
    name: "Pagos realizados",
  });
  expect(printedPayments.closest(".print-exclude")).toBeNull();
  expect(
    within(printedPayments).getByRole("cell", { name: "-15,25 €" }),
  ).toBeTruthy();
  expect(
    within(printedPayments)
      .getByRole("columnheader", { name: "Acciones" })
      .classList.contains("print-exclude"),
  ).toBe(true);
  await user.click(screen.getByRole("rowheader", { name: "Compra A" }));
  expect(screen.queryByRole("cell", { name: "Primera cuota" })).toBeNull();
});

it("permite el alta con nombre e importe y muestra las cuotas como desconocidas", async () => {
  mockDialog();
  const purchases = [
    {
      id: "a",
      nombre: "Existente",
      importe_compra: "80.00",
      total_cuotas: null,
      notas:
        "Nota completa de una financiación cuyo número de cuotas aún se desconoce.",
    },
  ];
  api.list.mockImplementation(async (table) =>
    table === "financiaciones" ? [...purchases] : [],
  );
  api.save.mockResolvedValue(undefined);
  api.save.mockClear();
  const user = userEvent.setup();
  render(<FinancingPage uid="owner" />);
  const title = await screen.findByRole("heading", {
    name: "Detalle de Existente",
  });
  const detail = title.closest("section")!;
  expect(within(detail).getByText(purchases[0].notas)).toBeTruthy();
  expect(within(detail).getAllByText("Sin indicar")).toHaveLength(3);
  await user.click(screen.getByRole("button", { name: "Nueva financiación" }));
  const dialog = within(
    screen.getByRole("dialog", { name: "Nueva financiación" }),
  );
  await user.type(dialog.getByLabelText("Nombre"), "Compra nueva");
  await user.type(dialog.getByLabelText("Importe compra (€)"), "120");
  await user.click(dialog.getByRole("button", { name: "Guardar" }));
  await waitFor(() =>
    expect(api.save).toHaveBeenLastCalledWith(
      "financiaciones",
      "owner",
      {
        nombre: "Compra nueva",
        importe_compra: "120.00",
        notas: "",
        total_cuotas: null,
        fecha_inicio: null,
        fecha_fin: null,
      },
      undefined,
    ),
  );
});
