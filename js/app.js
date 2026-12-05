(() => {
"use strict";
const DRCL = window.DRCL = window.DRCL || {};
const { firebaseConfig, PATRON_ID, crearDatosDemo } = DRCL;

const $ = id => document.getElementById(id);
const INACTIVIDAD_MS = 15 * 60 * 1000;
const dinero = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const fecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short" });

let datos, usuario = null, productos = [], movimientos = [];
let editando = null, bajas = [], camara = null, codigoActual = null;

/* Utilidades: todo el contenido se inserta como texto, nunca como HTML. */
function el(tag, props = {}, ...hijos) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...hijos.filter(h => h !== null && h !== undefined));
  return n;
}
const boton = (texto, fn, clase = "btn mini") => el("button", { type: "button", className: clase, textContent: texto, onclick: fn });
const esAdmin = () => usuario?.rol === "admin";
const porCodigo = c => productos.find(p => p.codigo === c);

function estadoDe(p) {
  if (p.stock === 0) return ["agotado", "Agotado"];
  if (p.stock < p.stockMin) return ["bajo", "Bajo el mínimo"];
  if (p.stock > p.stockMax) return ["exceso", "Sobre el máximo"];
  return ["ok", "En rango"];
}
const insignia = p => { const [c, t] = estadoDe(p); return el("span", { className: "estado " + c, textContent: t }); };

let tToast;
function avisar(msg, mal = false) {
  const t = $("toast");
  t.textContent = msg; t.className = "ver" + (mal ? " mal" : "");
  clearTimeout(tToast); tToast = setTimeout(() => t.className = "", 3500);
}
function mensajeError(e) {
  const mapa = {
    "auth/invalid-credential": "Correo o contraseña incorrectos. Si aún no tienes cuenta, selecciona «Crear cuenta de empleado».",
    "auth/user-not-found": "No existe una cuenta con ese correo. Selecciona «Crear cuenta de empleado».",
    "auth/invalid-email": "El correo no es válido.",
    "auth/email-already-in-use": "Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.",
    "auth/weak-password": "La contraseña no cumple los requisitos de Firebase.",
    "auth/operation-not-allowed": "El administrador debe habilitar el acceso por correo y contraseña en Firebase.",
    "auth/too-many-requests": "Demasiados intentos. Espera unos minutos.",
    "auth/network-request-failed": "Sin conexión. Revisa tu internet.",
    "permission-denied": "No tienes permiso para hacer esto."
  };
  return mapa[e.code] || e.message || "Algo salió mal. Inténtalo de nuevo.";
}

/* Navegación */
function ir(vista) {
  document.querySelectorAll(".vista").forEach(v => v.hidden = v.id !== "v-" + vista);
  document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("activo", b.dataset.vista === vista));
  if (vista !== "escaner") detenerCamara();
}
$("nav").addEventListener("click", e => {
  const v = e.target.dataset.vista;
  if (!v) return;
  if (v === "formulario") abrirFormulario(); else ir(v);
});

/* Sesión */
let fallos = 0, bloqueadoHasta = 0;
let creandoCuenta = false;
$("btnRegistro").onclick = () => {
  creandoCuenta = !creandoCuenta;
  $("btnAcceso").textContent = creandoCuenta ? "Crear cuenta" : "Iniciar sesión";
  $("btnRecuperar").hidden = creandoCuenta;
  $("btnRegistro").textContent = creandoCuenta ? "Ya tengo cuenta" : "Crear cuenta de empleado";
  $("notaRegistro").hidden = !creandoCuenta;
  $("clave").autocomplete = creandoCuenta ? "new-password" : "current-password";
  $("errorAcceso").textContent = "";
  fallos = 0; bloqueadoHasta = 0;
};
$("formAcceso").addEventListener("submit", async e => {
  e.preventDefault();
  const error = $("errorAcceso"), btn = e.submitter;
  if (!creandoCuenta && Date.now() < bloqueadoHasta) return error.textContent = "Espera un minuto antes de volver a intentar.";
  error.textContent = ""; btn.disabled = true;
  try {
    if (creandoCuenta) {
      await datos.registrar($("correo").value.trim(), $("clave").value);
    } else {
      await datos.entrar($("correo").value.trim(), $("clave").value);
    }
    fallos = 0;
  } catch (err) {
    if (!creandoCuenta && ++fallos >= 5) { bloqueadoHasta = Date.now() + 60000; fallos = 0; }
    error.textContent = mensajeError(err);
  } finally { btn.disabled = false; $("clave").value = ""; }
});
$("btnRecuperar").onclick = async () => {
  const c = $("correo").value.trim();
  if (!c) return $("errorAcceso").textContent = "Escribe tu correo y vuelve a pulsar.";
  try { await datos.recuperar(c); avisar("Si la cuenta existe, recibirás un correo."); }
  catch (e) { $("errorAcceso").textContent = mensajeError(e); }
};
$("btnDemo").onclick = () => datos.entrar();
$("btnSalir").onclick = () => datos.salir();

let tInactivo;
function reiniciarInactividad() {
  clearTimeout(tInactivo);
  if (usuario) tInactivo = setTimeout(async () => {
    await datos.salir();
    $("errorAcceso").textContent = "Sesión cerrada por inactividad.";
  }, INACTIVIDAD_MS);
}
["pointerdown", "keydown"].forEach(ev => document.addEventListener(ev, reiniciarInactividad));

function alCambiarSesion(u) {
  usuario = u;
  bajas.forEach(f => f()); bajas = [];
  productos = []; movimientos = [];
  document.querySelectorAll("dialog[open]").forEach(d => d.close("no"));
  $("acceso").hidden = !!u; $("app").hidden = !u;
  reiniciarInactividad();
  if (!u) { detenerCamara(); limpiarResultado(); pintar(); return; }
  $("errorAcceso").textContent = "";
  $("quien").textContent = `${u.correo} · ${u.rol === "admin" ? "Administrador" : "Empleado"}`;
  document.querySelectorAll(".solo-admin").forEach(n => n.hidden = !esAdmin());
  const fallo = e => avisar(mensajeError(e), true);
  bajas.push(datos.escucharProductos(l => { productos = l; pintar(); }, fallo));
  bajas.push(datos.escucharMovimientos(l => { movimientos = l; pintarHistorial(); }, fallo));
  ir("resumen");
}

/* Pintado */
function pintar() {
  const bajos = productos.filter(p => p.stock < p.stockMin || p.stock === 0);
  $("cTotal").textContent = productos.length;
  $("cUnidades").textContent = productos.reduce((s, p) => s + p.stock, 0).toLocaleString("es-CO");
  $("cValor").textContent = dinero.format(productos.reduce((s, p) => s + p.stock * p.precio, 0));
  $("cBajo").textContent = bajos.length;
  $("listaAlertas").replaceChildren(...(bajos.length ? bajos.map(p => el("li", {},
    el("span", {}, el("strong", { textContent: p.nombre }), ` · ${p.stock} de mínimo ${p.stockMin}`),
    el("span", { className: "celda-acciones" }, insignia(p), boton("Mover stock", () => abrirStock(p.codigo))))) :
    [el("li", { textContent: "Todo el inventario está sobre el mínimo." })]));

  const cats = [...new Set(productos.map(p => p.categoria).filter(Boolean))].sort();
  const sel = $("fCategoria"), previo = sel.value;
  sel.replaceChildren(new Option("Todas las categorías", ""), ...cats.map(c => new Option(c, c)));
  sel.value = cats.includes(previo) ? previo : "";
  $("categorias").replaceChildren(...cats.map(c => new Option(c)));
  pintarTabla();
  if (codigoActual) mostrarResultado(codigoActual);
  pintarHistorial();
}

function filtrados() {
  const q = $("buscar").value.trim().toLowerCase(), cat = $("fCategoria").value, est = $("fEstado").value, o = $("orden").value;
  return productos
    .filter(p => (!q || [p.nombre, p.codigo, p.ubicacion].join(" ").toLowerCase().includes(q))
      && (!cat || p.categoria === cat) && (!est || estadoDe(p)[0] === est))
    .sort((a, b) => o === "stock" ? a.stock - b.stock : o === "precio" ? b.precio - a.precio : a.nombre.localeCompare(b.nombre, "es"));
}
function pintarTabla() {
  const lista = filtrados();
  $("filas").replaceChildren(...lista.map(p => el("tr", {},
    el("td", {}, el("strong", { textContent: p.nombre }), el("small", { textContent: [p.categoria, p.ubicacion].filter(Boolean).join(" · ") })),
    el("td", {}, el("code", { textContent: p.codigo })),
    el("td", { className: "num", textContent: dinero.format(p.precio) }),
    el("td", { className: "num", textContent: p.stock }),
    el("td", { className: "num", textContent: `${p.stockMin} · ${p.stockMax}` }),
    el("td", {}, insignia(p)),
    el("td", {}, el("div", { className: "celda-acciones" },
      boton("Stock", () => abrirStock(p.codigo)),
      boton("QR", () => abrirQR(p.codigo)),
      esAdmin() ? boton("Editar", () => abrirFormulario(p.codigo)) : null,
      esAdmin() ? boton("Eliminar", () => abrirBorrar(p.codigo)) : null)))));
  $("vacio").hidden = lista.length > 0;
  $("vacio").textContent = productos.length ? "Ningún producto coincide con los filtros." : "Aún no hay productos. Usa «Agregar» para crear el primero.";
}
function pintarHistorial() {
  const nombres = { creacion: "Creación", edicion: "Edición", entrada: "Entrada", salida: "Salida", eliminacion: "Eliminación" };
  $("filasHist").replaceChildren(...movimientos.map(m => el("tr", {},
    el("td", { textContent: fecha.format(m.fecha) }),
    el("td", {}, el("strong", { textContent: m.productoNombre }), el("small", { textContent: m.productoId })),
    el("td", { textContent: nombres[m.tipo] || m.tipo }),
    el("td", { className: "num", textContent: (m.cantidad > 0 ? "+" : "") + m.cantidad }),
    el("td", { className: "num", textContent: m.stockDespues }),
    el("td", { textContent: m.correo }),
    el("td", { textContent: m.nota || "" }))));
}
["buscar", "fCategoria", "fEstado", "orden"].forEach(i => $(i).addEventListener("input", pintarTabla));

/* Exportar CSV (neutraliza fórmulas de hoja de cálculo) */
$("btnExportar").onclick = () => {
  const celda = v => {
    let s = String(v ?? "");
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const campos = ["codigo", "nombre", "categoria", "ubicacion", "precio", "stock", "stockMin", "stockMax", "descripcion"];
  const csv = "﻿" + [campos, ...filtrados().map(p => campos.map(c => p[c]))].map(f => f.map(celda).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  el("a", { href: url, download: "inventario-drcl.csv" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/* Agregar y editar */
const CAMPOS = ["codigo", "nombre", "categoria", "ubicacion", "precio", "stock", "stockMin", "stockMax", "descripcion"];
function abrirFormulario(codigo, nuevoCodigo = "") {
  if (codigo && !esAdmin()) return;
  const p = codigo ? porCodigo(codigo) : null;
  editando = p ? { codigo: p.codigo, version: p.version } : null;
  $("formProducto").reset();
  CAMPOS.forEach(c => $("p-" + c).value = p ? p[c] : "");
  if (!p) $("p-codigo").value = nuevoCodigo;
  $("p-codigo").readOnly = !!p; $("btnGenerar").hidden = !!p;
  $("tituloForm").textContent = p ? "Modificar producto" : "Agregar producto";
  $("errorForm").textContent = "";
  ir("formulario");
}
$("btnGenerar").onclick = () => {
  const b = crypto.getRandomValues(new Uint8Array(4));
  $("p-codigo").value = "DRCL-" + [...b].map(x => x.toString(16).padStart(2, "0")).join("").toUpperCase();
};
$("btnCancelar").onclick = () => ir("productos");
$("formProducto").addEventListener("submit", async e => {
  e.preventDefault();
  const d = Object.fromEntries(CAMPOS.map(c => [c, $("p-" + c).value]));
  $("errorForm").textContent = ""; $("btnGuardar").disabled = true;
  try {
    if (editando) await datos.editar(editando.codigo, d, editando.version);
    else await datos.crear(d);
    avisar("Producto guardado"); ir("productos");
  } catch (err) { $("errorForm").textContent = mensajeError(err); }
  finally { $("btnGuardar").disabled = false; }
});

/* Diálogos */
function conectarDialogo(form, error, accion) {
  $(form).addEventListener("submit", async e => {
    if (e.submitter?.value !== "ok") return;
    e.preventDefault();
    e.submitter.disabled = true; $(error).textContent = "";
    const btn = e.submitter;
    try { await accion(); $(form).closest("dialog").close(); }
    catch (err) { $(error).textContent = mensajeError(err); }
    finally { btn.disabled = false; }
  });
}
let objetivo = null;
function abrirStock(codigo, tipo = "entrada") {
  const p = porCodigo(codigo); if (!p) return;
  objetivo = { codigo };
  $("formStock").reset(); $("s-tipo").value = tipo; $("errorStock").textContent = "";
  $("stockTitulo").textContent = `${p.nombre} (${p.stock} disponibles)`;
  $("dlgStock").showModal();
}
conectarDialogo("formStock", "errorStock", async () => {
  const n = Number($("s-cantidad").value);
  if (!Number.isInteger(n) || n < 1) throw new Error("La cantidad debe ser un entero mayor que cero.");
  await datos.ajustar(objetivo.codigo, $("s-tipo").value === "salida" ? -n : n, $("s-nota").value.trim());
  avisar("Movimiento registrado");
});
function abrirBorrar(codigo) {
  const p = porCodigo(codigo); if (!p) return;
  objetivo = { codigo, version: p.version };
  $("formBorrar").reset(); $("errorBorrar").textContent = "";
  $("borrarTexto").textContent = `Se eliminará «${p.nombre}» (${p.codigo}). Esta acción no se puede deshacer.`;
  $("dlgBorrar").showModal();
}
conectarDialogo("formBorrar", "errorBorrar", async () => {
  if ($("b-confirma").value.trim() !== objetivo.codigo) throw new Error("El código no coincide.");
  await datos.eliminar(objetivo.codigo, objetivo.version);
  avisar("Producto eliminado");
});

/* Etiqueta QR */
function abrirQR(codigo) {
  const p = porCodigo(codigo); if (!p) return;
  const qr = window.qrcode(0, "M"); qr.addData(p.codigo); qr.make();
  const n = qr.getModuleCount(), t = 8, margen = 4, c = $("lienzoQR");
  c.width = c.height = (n + margen * 2) * t;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000";
  for (let f = 0; f < n; f++) for (let k = 0; k < n; k++) if (qr.isDark(f, k)) g.fillRect((k + margen) * t, (f + margen) * t, t, t);
  $("qrNombre").textContent = p.nombre; $("qrCodigo").textContent = p.codigo;
  $("descargarQR").href = c.toDataURL("image/png"); $("descargarQR").download = `QR-${p.codigo}.png`;
  $("dlgQR").showModal();
}
$("imprimirQR").onclick = () => window.print();

/* Escáner */
function limpiarResultado() {
  codigoActual = null;
  $("resultado").replaceChildren(el("p", { className: "vacio", textContent: "Escanea un código para ver el producto." }));
}
function mostrarResultado(codigo) {
  codigoActual = codigo;
  const caja = $("resultado"), p = porCodigo(codigo);
  if (!PATRON_ID.test(codigo)) {
    return caja.replaceChildren(el("h3", { textContent: "Código no compatible" }),
      el("p", { textContent: `Se leyó «${codigo}». El ID solo admite letras, números, punto, guion y guion bajo.` }));
  }
  if (!p) {
    return caja.replaceChildren(el("h3", { textContent: "Producto no registrado" }), el("p", {}, "ID leído: ", el("code", { textContent: codigo })),
      boton("Registrar con este ID", () => abrirFormulario(null, codigo), "btn primario"));
  }
  const dl = el("dl");
  [["ID", p.codigo], ["Precio", dinero.format(p.precio)], ["Stock", p.stock], ["Mínimo", p.stockMin], ["Máximo", p.stockMax],
   ["Categoría", p.categoria || "—"], ["Ubicación", p.ubicacion || "—"]]
    .forEach(([k, v]) => dl.append(el("dt", { textContent: k }), el("dd", { textContent: v })));
  caja.replaceChildren(el("h3", { textContent: p.nombre }), insignia(p), dl,
    el("div", { className: "acciones" },
      boton("Entrada", () => abrirStock(p.codigo, "entrada"), "btn primario"),
      boton("Salida", () => abrirStock(p.codigo, "salida"), "btn"),
      esAdmin() ? boton("Modificar", () => abrirFormulario(p.codigo), "btn") : null));
}
async function detenerCamara() {
  const c = camara; camara = null;
  $("btnCamara").textContent = "Activar cámara";
  if (c) try { await c.stop(); c.clear(); } catch {}
}
$("btnCamara").onclick = async () => {
  if (camara) return detenerCamara();
  const btn = $("btnCamara"); btn.disabled = true;
  const lector = new window.Html5Qrcode("lector");
  try {
    let leido = false;
    await lector.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 220, height: 220 } }, texto => {
      if (leido) return;
      leido = true; navigator.vibrate?.(80); detenerCamara(); mostrarResultado(texto.trim());
    });
    camara = lector; btn.textContent = "Detener cámara";
    if ($("v-escaner").hidden || !usuario) detenerCamara();
  } catch {
    avisar("No se pudo abrir la cámara. Revisa el permiso y usa localhost o HTTPS.", true);
  } finally { btn.disabled = false; }
};
$("archivoQR").onchange = async e => {
  const archivo = e.target.files[0]; if (!archivo) return;
  await detenerCamara();
  try { mostrarResultado((await new window.Html5Qrcode("lectorOculto").scanFile(archivo, false)).trim()); }
  catch { avisar("No se encontró un código legible en la imagen.", true); }
  e.target.value = "";
};
$("formManual").addEventListener("submit", e => {
  e.preventDefault();
  const c = $("codigoManual").value.trim();
  if (c) mostrarResultado(c);
  $("codigoManual").value = "";
});

/* Arranque */
async function iniciar() {
  const demo = firebaseConfig.apiKey.startsWith("TU_");
  try {
    datos = demo ? crearDatosDemo()
      : await DRCL.crearDatosFirebase(firebaseConfig);
  } catch {
    $("acceso").hidden = false; $("cargando").hidden = true;
    return $("errorAcceso").textContent = "No se pudo conectar con Firebase. Revisa la configuración y tu conexión.";
  }
  $("formAcceso").hidden = demo; $("accesoDemo").hidden = !demo; $("avisoDemo").hidden = !demo;
  $("cargando").hidden = true;
  datos.onSesion(alCambiarSesion, msg => {
    alCambiarSesion(null);
    if (creandoCuenta) $("btnRegistro").click();
    $("errorAcceso").textContent = msg;
  });
}
iniciar();
})();
