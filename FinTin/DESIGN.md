# Diseño de FinTin

## Mesa de control azul

FinTin debe permitir leer un importe a primera vista, compararlo con la columna contigua y reconocer en qué contexto se está consultando. La dirección **Mesa de control**, seleccionada en su variante azul, aplica ese criterio a las pantallas actuales. La matriz y el registro de cuentas de GnuCash son una referencia para la alineación de importes y la visibilidad de los estados; FinTin conserva su propia composición y sus propios componentes. [Registro de cuentas de GnuCash](https://code.gnucash.org/docs/C/gnucash-manual/gui-acct-reg.html)

La navegación existente mantiene sus rutas, orden, iconos Lucide y formas de plegarse. La identidad se expresa con superficies planas, divisores, densidad de tabla, un carril azul marino y cifras destacadas. Se conserva el logotipo original.

## Tokens

Los tokens viven en `src/style.css`, dentro de `:root`. Los gráficos de Resumen, Comparativas y Financiera usan esos mismos tokens.

| Rol | Token y valor |
| --- | --- |
| Fondo de trabajo y tinta | `--canvas` · `#E9F0F7`, `--ink` · `#142A40` |
| Tablas, paneles y selección | `--surface` · `#FCFDFF`, `--surface-header` · `#E0EBF6`, `--surface-selected` · `#DBEAFA` |
| Navegación | `--rail` · `#102A45`, `--rail-active` · `#224D73`, `--rail-ink` · `#F5F9FF` |
| Acción y foco | `--accent` · `#164C80`, `--focus` · `#115C9F`, `--rail-focus` · `#90CDFF` |
| Texto secundario y bordes | `--muted` · `#465F77`, `--line-control` · `#778DA5`, `--line` · `#B7C8DA` |
| Estados | `--positive` · `#216247`, `--negative` · `#9B392C`, `--warning` · `#694715`. Sus fondos tienen tokens propios. |
| Tipografía | `--font-interface` usa Segoe UI con respaldo del sistema. `--font-amount` usa Cascadia Mono o Consolas para los totales. Las tablas emplean cifras tabulares. |
| Espaciado, forma y movimiento | Escala `--space-1` a `--space-5` de 4, 8, 12, 16 y 24 px. Radios de 3 px en controles y 4 px en paneles. `--motion-feedback` de 140 ms para el cambio de fondo y borde de botones. |

## Patrones

- **Escritorio.** El carril existente usa fondo azul marino, texto claro y un filete para la opción activa. Los filtros y encabezados de tabla usan azul claro. Resalta el neto con una regla azul y conserva el color semántico del importe.
- **Tablet y móvil.** Mantén la navegación adaptativa existente. Reduce los márgenes de contenido y presenta los filtros generales en dos columnas en móvil, con espacio adicional para el selector de cuenta cuando es el cuarto filtro. Deja el desplazamiento horizontal dentro de las tablas anchas para conservar las columnas y fechas visibles al recorrerlas.
- **Datos y estados.** Reserva el color verde para coincidencias o valores favorables, el terracota para gastos y errores y el ámbar para avisos. Consérvalos junto con los signos, etiquetas o iconos que transmiten el significado. Diferencia los periodos en Comparativas por su posición, leyenda y tono. Conserva el acceso a cifras exactas en los gráficos.
- **Acceso, formularios y diálogos.** Usa la misma paleta en campos, mensajes, formularios y controles. Reserva la sombra para capas superpuestas. Los estados de carga y ausencia de datos comparten un área delimitada; el error tiene fondo y filete propios.
- **Foco y movimiento.** Mantén un contorno de foco visible sobre superficies claras y sobre el carril oscuro. Respeta `prefers-reduced-motion`. Prioriza el contraste del texto y el reajuste al ampliar. Los controles de las tablas conservan su densidad y sus etiquetas accesibles.
- **Impresión.** Conserva las reglas de página, cuadrícula y cabeceras repetidas. La vista de impresión oculta navegación, filtros y capas interactivas. Financiera conserva su formato A4 vertical.

Esta intervención se limita a la presentación. Las operaciones de acceso, cálculo, importación, edición, conciliación y generación de informes emplean los flujos existentes.
