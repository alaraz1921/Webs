import { useEffect, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import type Decimal from "decimal.js";
import { list, saveMonthlyControl } from "./api";
import { ContractEditor, DecimalField } from "./ContractForms";
import { amount, moneyWithSymbol, totals } from "./finance";
import { months, type MonthlyControl, type Movement } from "./types";
import { Empty, ErrorBox, Panel, text } from "./ui";

const fields = [
  ["ingreso", "Ingresos"],
  ["gasto", "Gastos"],
  ["balance", "Neto"],
  ["no_computable", "No computable"],
] as const;
const monthFormat = new Intl.DateTimeFormat("es-ES", {
  month: "long",
  timeZone: "UTC",
});

export function useMonthlyControls(
  uid: string,
  year: number,
  currency: string,
) {
  const scope = `${uid}|${year}|${currency}`;
  const [result, setResult] = useState<{
    scope: string;
    rows: MonthlyControl[];
    error: string;
  }>();

  useEffect(() => {
    if (!currency) return;
    let active = true;
    list<MonthlyControl>("controles_mensuales", uid, {
      ejercicio: year,
      moneda: currency,
    })
      .then((rows) => {
        if (active) setResult({ scope, rows, error: "" });
      })
      .catch((error: Error) => {
        if (active) setResult({ scope, rows: [], error: error.message });
      });
    return () => {
      active = false;
    };
  }, [scope, uid, year, currency]);

  const current = currency && result?.scope === scope ? result : undefined;
  return {
    rows: current?.rows ?? [],
    error: current?.error
      ? `No se pudieron cargar los importes de control. ${current.error}`
      : "",
    busy: Boolean(currency && !current),
    async save(control: MonthlyControl) {
      await saveMonthlyControl(uid, year, currency, control);
      setResult((previous) =>
        previous?.scope === scope
          ? {
              ...previous,
              rows: [
                ...previous.rows.filter((row) => row.mes !== control.mes),
                control,
              ],
            }
          : previous,
      );
    },
  };
}

export function ControlIndicator({
  actual,
  expected,
  currency,
}: {
  actual: Decimal;
  expected?: string;
  currency: string;
}) {
  if (expected === undefined) return null;
  const matches = actual.eq(expected);
  const Icon = matches ? Check : X;
  const label = matches
    ? "Coincide con el importe de control"
    : "No coincide con el importe de control";
  return (
    <span
      className={`control-indicator ${matches ? "positive" : "negative"}`}
      role="img"
      aria-label={label}
      title={`${label}. Calculado ${moneyWithSymbol(actual, currency)} · Control ${moneyWithSymbol(expected, currency)}`}
    >
      <Icon size={15} strokeWidth={2.5} aria-hidden="true" />
    </span>
  );
}

export function MonthlyControls({
  uid,
  year,
  currency,
  movements,
}: {
  uid: string;
  year: number;
  currency: string;
  movements: Movement[];
}) {
  const controls = useMonthlyControls(uid, year, currency);
  const [editing, setEditing] = useState<number>();
  const currencyMovements = movements.filter(
    (movement) => movement.moneda === currency,
  );
  const columns = months.map((heading, index) => {
    const month = index + 1;
    return {
      heading,
      name: monthFormat.format(Date.UTC(year, index, 1)),
      month,
      control: controls.rows.find((row) => row.mes === month),
      actual: totals(
        currencyMovements.filter(
          (row) => Number(row.fecha_valor.slice(5, 7)) === month,
        ),
      ),
    };
  });
  const selected = editing === undefined ? undefined : columns[editing - 1];

  return (
    <Panel title="Importes de control mensuales">
      <p className="muted">
        {year} · {currency} · Todas las cuentas. Introduce los gastos con su
        signo.
      </p>
      <ErrorBox error={controls.error} />
      {controls.busy ? (
        <Empty>Cargando importes de control…</Empty>
      ) : (
        !controls.error && (
          <div className="table-wrap">
            <table
              className="compact-table year-matrix"
              aria-label="Importes de control mensuales"
            >
              <thead>
                <tr>
                  <th scope="col">Concepto</th>
                  {columns.map(({ heading, name }) => (
                    <th scope="col" key={heading}>
                      <abbr title={name}>{heading}</abbr>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {fields.map(([field, label]) => (
                  <tr key={field}>
                    <th scope="row">{label}</th>
                    {columns.map(({ month, actual, control }) => (
                      <td key={month} className="control-amount">
                        {control
                          ? moneyWithSymbol(control[field], currency)
                          : "—"}
                        <ControlIndicator
                          actual={actual[field]}
                          expected={control?.[field]}
                          currency={currency}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Acciones</th>
                  {columns.map(({ month, name }) => (
                    <td key={month}>
                      <button
                        type="button"
                        className="contract-icon"
                        aria-label={`Editar importes de ${name}`}
                        title={`Editar importes de ${name}`}
                        onClick={() => setEditing(month)}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )
      )}
      {selected && (
        <ContractEditor
          title={`Importes de control de ${selected.name} · ${year} · ${currency}`}
          onClose={() => setEditing(undefined)}
          onSave={async (data) => {
            await controls.save({
              mes: selected.month,
              ingreso: amount(text(data, "ingreso")),
              gasto: amount(text(data, "gasto")),
              balance: amount(text(data, "balance")),
              no_computable: amount(text(data, "no_computable")),
            });
            setEditing(undefined);
          }}
        >
          {fields.map(([field, label]) => (
            <DecimalField
              key={field}
              name={field}
              label={label}
              value={selected.control?.[field]}
            />
          ))}
        </ContractEditor>
      )}
    </Panel>
  );
}
