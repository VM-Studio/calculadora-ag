# Calculadora de Aguinaldos (SAC)

App web para calcular el aguinaldo (SAC) de uno o muchos trabajadores a partir de los archivos de lo pagado en el semestre. Todo corre en el navegador: **los archivos no se suben a ningún servidor**.

## Cómo correrla

```bash
npm install
npm run dev        # abre http://localhost:5173
```

Otros comandos:

```bash
npm run test       # tests (Vitest): motor de cálculo + lector con los archivos de /samples
npm run build      # build de producción en /dist
npm run samples    # regenera los archivos de ejemplo de /samples
```

## Formatos que acepta

- **Excel** `.xlsx` / `.xls`, **OpenDocument** `.ods` y **CSV** (separador `;`, `,`, tab o `|`; UTF-8 o Windows-1252). Se leen todas las hojas.
- **PDF con texto** (recibos individuales o planillas exportadas a PDF).
- **PDF escaneados e imágenes** (`.jpg`, `.png`, etc.) con OCR en español (con barra de progreso).

Las tablas pueden venir en formato **largo** (una fila por pago) o **ancho** (una fila por trabajador con columnas por quincena o mes: "1Q Ene", "Ene 1ra", "Quincena 1 Enero", "Enero", "01/2027", o "Enero" arriba y "1Q / 2Q" abajo). Los encabezados se buscan en las primeras 30 filas.

## Regla de cálculo

1. Monto de cada mes = suma de sus dos quincenas (o la única que haya).
2. Mejor mes = el de monto más alto del semestre.
3. Ingreso el primer día del semestre o antes → **SAC = mejor mes / 2**.
4. Ingreso posterior → **SAC = mejor mes / 360 × días** (desde el ingreso hasta el fin del semestre, ambos inclusive).
5. Ingreso posterior al fin del semestre → **0, "No corresponde"**.
6. Sólo se redondea el resultado final, a 2 decimales.

La lógica está en `src/core/sac.ts` (módulo puro, testeado en `src/core/sac.test.ts`).

## Archivos de ejemplo (`/samples`)

| Archivo | Qué prueba |
|---|---|
| `grupal-largo.xlsx` | Formato largo, título arriba (encabezados en fila 3), varios formatos de período, columnas no remunerativas, un pago fuera del semestre, hoja extra sin tabla |
| `grupal-ancho.xlsx` | Formato ancho con encabezados en fila 4, apellido y nombre separados, fila de TOTALES, columna "Total", fecha de egreso, trabajador sin CUIL ni fecha de ingreso; 2ª hoja con montos mensuales y "Subtotal" |
| `sueldos.csv` | Separador `;`, montos "$ 350.000,00", fechas "01-02-27", un pago repetido (mismo DNI que un CUIL del Excel) y un posible duplicado sin DNI |
| `recibo-romero-laura.pdf` | 3 recibos individuales (una página cada uno), datos buscados por etiqueta |

## Decisiones tomadas (ante ambigüedades)

- **Montos ambiguos**: la coma siempre es decimal; un punto seguido de exactamente 3 dígitos es separador de miles ("1.234" = mil doscientos treinta y cuatro) y con 1–2 dígitos es decimal ("1234.56").
- **Años de 2 dígitos**: 00–69 → 2000–2069; 70–99 → 1970–1999.
- **Período sin año** (p. ej. columna "Enero"): se asume el año del semestre elegido, con aviso.
- **Fecha de pago concreta**: se asigna al mes de esa fecha; la quincena se deduce del día (1–15 → 1ª, 16–31 → 2ª). En encabezados del formato ancho, una fecha del día 1 se toma como mes completo.
- **Pagos mensuales** (sin quincena): valen como el monto del mes. Si en el formato ancho un mes tiene columnas por quincena y también una mensual, se ignora la mensual (para no sumar dos veces).
- **Varias columnas de monto**: total remunerativo > bruto > total > neto/importe. Las de conceptos no remunerativos se descartan y se avisa.
- **CUIL y DNI**: se unifican por el DNI (un CUIL de 11 dígitos contiene el DNI). Números de hasta 6 dígitos se tratan como legajo.
- **Mismo nombre con distinto CUIL**: se dejan como personas distintas y se avisa.
- **Pagos repetidos** (misma quincena del mismo trabajador más de una vez): no se suman; por defecto vale el primero y la contadora puede elegir otro o sumarlos.
- **Nombre vacío debajo de un trabajador** (celdas combinadas verticalmente, formato largo): el pago se asigna al trabajador de la fila anterior.
- **Distintas fechas de ingreso** para el mismo trabajador en distintos archivos: se toma la más antigua y se avisa.
- **Empate en el mejor mes**: gana el primero del semestre (el monto es el mismo).
- **"Trabaja desde antes del semestre"**: se calcula como semestre completo; en la tabla se muestra "Antes del semestre".
- **Fecha de egreso**: se avisa, pero no modifica el cálculo (la regla literal no la contempla).
- **Quincenas faltantes**: se avisan sólo para los meses posteriores al ingreso (y anteriores al egreso, si lo hay).
- **OCR**: tesseract.js descarga su motor y el idioma español la primera vez desde su CDN; los archivos de sueldos no salen de la computadora.
- **Semestre por defecto**: 1° semestre 2027. Si se cambia el año con archivos cargados, se vuelven a leer.
