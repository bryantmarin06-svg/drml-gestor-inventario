(() => {
"use strict";
const DRCL = window.DRCL = window.DRCL || {};
const PATRON_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const texto = (v, max) => String(v ?? "").trim().slice(0, max);

function numero(v, nombre, { entero = false } = {}) {
  if (String(v).trim() === "") throw new Error(`Completa el campo ${nombre}.`);
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e12) throw new Error(`${nombre} debe ser un número positivo.`);
  if (entero && !Number.isInteger(n)) throw new Error(`${nombre} debe ser un número entero.`);
  return n;
}

function validarProducto(d) {
  const p = {
    codigo: texto(d.codigo, 64),
    nombre: texto(d.nombre, 120),
    categoria: texto(d.categoria, 60),
    ubicacion: texto(d.ubicacion, 60),
    descripcion: texto(d.descripcion, 500),
    precio: numero(d.precio, "Precio"),
    stock: numero(d.stock, "Stock actual", { entero: true }),
    stockMin: numero(d.stockMin, "Stock mínimo", { entero: true }),
    stockMax: numero(d.stockMax, "Stock máximo", { entero: true })
  };
  if (!PATRON_ID.test(p.codigo)) throw new Error("El ID solo admite letras, números, punto, guion y guion bajo (máximo 64).");
  if (!p.nombre) throw new Error("Escribe el nombre del producto.");
  if (p.stockMax < p.stockMin) throw new Error("El stock máximo no puede ser menor que el mínimo.");
  return p;
}

function nuevoStock(actual, delta) {
  if (!Number.isInteger(delta) || delta === 0) throw new Error("La cantidad debe ser un entero mayor que cero.");
  const s = actual + delta;
  if (s < 0) throw new Error(`No hay suficientes unidades. Disponibles: ${actual}.`);
  return s;
}
Object.assign(DRCL, { PATRON_ID, validarProducto, nuevoStock });
})();
