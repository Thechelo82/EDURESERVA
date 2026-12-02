/**
 * EDURESERVA — pantallas por rol.
 * Profesor elige turno, módulo y espacio.
 * Cada responsable confirma solo su espacio y ve sus reportes.
 */

const $ = (sel) => document.querySelector(sel);

const ui = {
  auth: $("#vista-auth"),
  app: $("#vista-app"),
  headerUser: $("#header-user"),
  headerLabel: $("#header-user-label"),
  formLogin: $("#form-login"),
  authMensaje: $("#auth-mensaje"),
  saludo: $("#saludo"),
  bajada: $("#bajada"),
  filtroFecha: $("#filtro-fecha"),
  filtroTurno: $("#filtro-turno"),
  filtroModulo: $("#filtro-modulo"),
  gridAulas: $("#grid-aulas"),
  panelProfesor: $("#panel-profesor"),
  panelResponsable: $("#panel-encargado"),
  panelAdmin: $("#panel-admin"),
  formReservar: $("#form-reservar"),
  reservaAula: $("#reserva-aula"),
  hintReserva: $("#hint-reserva"),
  reservaMensaje: $("#reserva-mensaje"),
  listaMisReservas: $("#lista-mis-reservas"),
  listaMisReportes: $("#lista-mis-reportes"),
  tablaSolicitudes: $("#tabla-solicitudes"),
  encargadoMensaje: $("#encargado-mensaje"),
  tituloSolicitudes: $("#titulo-solicitudes"),
  listaReportesEspacio: $("#lista-reportes-espacio"),
  formProfesor: $("#form-profesor"),
  adminMensaje: $("#admin-mensaje"),
  listaProfesores: $("#lista-profesores"),
  listaReportesAdmin: $("#lista-reportes-admin"),
  dialogo: $("#dialogo-reporte"),
  formReporte: $("#form-reporte"),
  reporteEspacio: $("#reporte-espacio"),
  reporteAula: $("#reporte-aula"),
  reporteMensaje: $("#reporte-mensaje"),
  listaAvisos: $("#lista-avisos"),
  avisosContador: $("#avisos-contador"),
  tarjetaAvisos: $("#tarjeta-avisos"),
  btnCampana: $("#btn-campana"),
  campanaCuenta: $("#campana-cuenta"),
  panelCampana: $("#panel-campana"),
  listaCampana: $("#lista-campana"),
};

let usuarioActual = null;
let aulasCache = [];
let turnosCache = [];
let modulosCache = [];
let aulaElegida = null;
let avisosCache = [];

const ETIQUETA_ESTADO = {
  disponible: "Disponible",
  ocupado: "Ocupado",
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
  cancelada: "Cancelada",
  abierto: "Abierto",
  resuelto: "Resuelto",
};

const NOMBRE_ROL = {
  profesor: "Profesor",
  administrador: "Administrador",
  responsable: "Responsable del aula digital",
  responsable_biblioteca: "Responsable de la biblioteca",
  responsable_auditorio: "Regente — responsable del auditorio",
};

const ESPACIO_ROL = {
  responsable: "Aula Digital",
  responsable_biblioteca: "Biblioteca",
  responsable_auditorio: "Auditorio",
};

const FOTO = {
  Biblioteca: "espacio-biblioteca.svg",
  Auditorio: "espacio-auditorio.svg",
  "Aula Digital": "espacio-aula-digital.svg",
};

const QUIEN_CONFIRMA = {
  Biblioteca: "el responsable de la biblioteca",
  Auditorio: "el regente del auditorio",
  "Aula Digital": "el responsable del aula digital",
};

const TIPO_PROBLEMA = {
  computadora: "Computadora",
  proyector: "Proyector",
  mobiliario: "Sillas o mesas",
  internet: "Internet",
  otro: "Otro",
};

const ROLES_RESPONSABLE = new Set(Object.keys(ESPACIO_ROL));

function mostrar(el) {
  el.hidden = false;
  el.classList.remove("hidden");
}

function ocultar(el) {
  el.hidden = true;
  el.classList.add("hidden");
}

function setMensaje(nodo, texto, tipo = "") {
  if (!nodo) return;
  nodo.textContent = texto;
  nodo.classList.remove("error", "ok");
  if (tipo) nodo.classList.add(tipo);
}

function badge(estado) {
  const mapa = {
    disponible: "badge-disponible",
    aprobada: "badge-disponible",
    resuelto: "badge-disponible",
    ocupado: "badge-ocupado",
    rechazada: "badge-ocupado",
    cancelada: "badge-cancelada",
    pendiente: "badge-pendiente",
    abierto: "badge-pendiente",
  };
  return `<span class="badge ${mapa[estado] || "badge-pendiente"}">${ETIQUETA_ESTADO[estado] || estado}</span>`;
}

function etiquetaModulo(id) {
  const m = modulosCache.find((x) => x.id === id);
  return m ? `${m.etiqueta} (${m.horario})` : id;
}

function hoyISO() {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

function escapar(texto) {
  return String(texto ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function api(ruta, opciones = {}) {
  const resp = await fetch(ruta, {
    headers: { "Content-Type": "application/json", ...(opciones.headers || {}) },
    credentials: "same-origin",
    ...opciones,
  });
  let data = {};
  try {
    data = await resp.json();
  } catch {
    data = { error: "Respuesta inválida del servidor." };
  }
  if (!resp.ok) {
    const error = new Error(data.error || `Error HTTP ${resp.status}`);
    error.status = resp.status;
    throw error;
  }
  return data;
}

function llenarModulos() {
  const turno = turnosCache.find((t) => t.id === ui.filtroTurno.value) || turnosCache[0];
  const modulos = turno ? turno.modulos : [];
  ui.filtroModulo.innerHTML = modulos
    .map((m) => `<option value="${m.id}">${m.etiqueta} · ${m.horario}</option>`)
    .join("");
}

ui.formLogin.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ui.formLogin);
  try {
    const data = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ email: fd.get("email"), password: fd.get("password") }),
    });
    entrar(data.usuario);
  } catch (err) {
    setMensaje(ui.authMensaje, err.message, "error");
  }
});

$("#btn-logout").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" });
  usuarioActual = null;
  aulaElegida = null;
  ocultar(ui.app);
  ocultar(ui.headerUser);
  cerrarCampana();
  mostrar(ui.auth);
});

function entrar(usuario) {
  usuarioActual = usuario;
  ocultar(ui.auth);
  mostrar(ui.app);
  mostrar(ui.headerUser);
  ui.headerLabel.textContent = `${usuario.nombre} · ${NOMBRE_ROL[usuario.rol] || usuario.rol}`;
  ocultar(ui.panelProfesor);
  ocultar(ui.panelResponsable);
  ocultar(ui.panelAdmin);

  const espacio = ESPACIO_ROL[usuario.rol];
  if (espacio) {
    ui.saludo.textContent = NOMBRE_ROL[usuario.rol];
    ui.bajada.textContent = `Confirmás las reservas y los problemas de ${espacio}.`;
    ui.tituloSolicitudes.textContent = `Solicitudes de ${espacio}`;
    mostrar(ui.panelResponsable);
  } else if (usuario.rol === "administrador") {
    ui.saludo.textContent = "Panel del administrador";
    ui.bajada.textContent = "Registrá profesores y revisá el estado de los espacios.";
    mostrar(ui.panelAdmin);
  } else {
    ui.saludo.textContent = "Panel del profesor";
    ui.bajada.textContent = "Elegí turno, módulo y el espacio que necesitás.";
    mostrar(ui.panelProfesor);
  }
  cargarDashboard();
}

async function cargarModulos() {
  const data = await api("/api/modulos");
  turnosCache = data.turnos || [];
  modulosCache = data.modulos || turnosCache.flatMap((t) => t.modulos);
  llenarModulos();
}

function actualizarHint() {
  const aula = aulasCache.find((a) => String(a.id) === String(ui.reservaAula.value));
  if (!aula) return;
  aulaElegida = aula.id;
  const quien = QUIEN_CONFIRMA[aula.nombre] || "el responsable del espacio";
  ui.hintReserva.textContent = `La reserva de ${aula.nombre} la confirma ${quien}. Usa la fecha, el turno y el módulo de arriba.`;
}

async function cargarAulas() {
  const fecha = ui.filtroFecha.value;
  const modulo = ui.filtroModulo.value;
  const data = await api(`/api/aulas?fecha=${encodeURIComponent(fecha)}&modulo=${encodeURIComponent(modulo)}`);
  aulasCache = data.aulas;
  const esProfesor = usuarioActual?.rol === "profesor";
  ui.gridAulas.innerHTML = aulasCache
    .map((aula, i) => {
      const elegida = esProfesor && String(aulaElegida ?? ui.reservaAula.value) === String(aula.id);
      return `
      <article class="aula-card ${elegida ? "is-selected" : ""}" style="animation-delay:${i * 70}ms">
        <img class="aula-foto" src="${FOTO[aula.nombre] || "escudo.svg"}" alt="">
        <h4>${escapar(aula.nombre)}</h4>
        <p>${escapar(aula.descripcion)}</p>
        ${badge(aula.estado)}
        <div class="aula-acciones">
          ${esProfesor ? `<button type="button" class="btn btn-primary btn-sm" data-elegir="${aula.id}">Elegir este espacio</button>` : ""}
          <button type="button" class="btn btn-ghost btn-sm" data-reportar="${aula.id}" data-nombre="${escapar(aula.nombre)}">Reportar problema</button>
        </div>
      </article>`;
    })
    .join("");
  ui.reservaAula.innerHTML = aulasCache
    .map((aula) => `<option value="${aula.id}" ${String(aula.id) === String(aulaElegida) ? "selected" : ""}>${aula.nombre} — ${ETIQUETA_ESTADO[aula.estado]}</option>`)
    .join("");
  if (esProfesor) actualizarHint();
}

ui.filtroTurno.addEventListener("change", () => {
  llenarModulos();
  cargarAulas().catch((err) => setMensaje(ui.authMensaje, err.message, "error"));
});

ui.filtroModulo.addEventListener("change", () => {
  cargarAulas().catch((err) => setMensaje(ui.authMensaje, err.message, "error"));
});

$("#form-filtros").addEventListener("submit", (ev) => {
  ev.preventDefault();
  cargarAulas().catch((err) => setMensaje(ui.authMensaje, err.message, "error"));
});

ui.gridAulas.addEventListener("click", (ev) => {
  const elegir = ev.target.closest("[data-elegir]");
  const reportar = ev.target.closest("[data-reportar]");
  if (elegir) {
    aulaElegida = elegir.dataset.elegir;
    ui.reservaAula.value = aulaElegida;
    actualizarHint();
    cargarAulas();
    ui.formReservar.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  if (reportar) abrirReporte(reportar.dataset.reportar, reportar.dataset.nombre);
});

ui.reservaAula.addEventListener("change", () => {
  aulaElegida = ui.reservaAula.value;
  actualizarHint();
  document.querySelectorAll(".aula-card").forEach((card, i) => {
    card.classList.toggle("is-selected", String(aulasCache[i]?.id) === String(aulaElegida));
  });
});

ui.formReservar.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ui.formReservar);
  try {
    await api("/api/reservar", {
      method: "POST",
      body: JSON.stringify({
        id_aula: Number(fd.get("id_aula")),
        fecha: ui.filtroFecha.value,
        modulo_horario: ui.filtroModulo.value,
        materia_motivo: fd.get("materia_motivo"),
      }),
    });
    setMensaje(ui.reservaMensaje, "Solicitud enviada. Quedó pendiente de confirmación.", "ok");
    ui.formReservar.reset();
    await cargarAulas();
    await cargarMisReservas();
    await cargarAvisos();
  } catch (err) {
    setMensaje(ui.reservaMensaje, err.message, "error");
  }
});

let reservasCache = [];
let detalleActual = null;

function fechaRespuesta(valor, estado) {
  if (!valor) return "Todavía no hubo respuesta.";
  const texto = new Date(valor).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
  if (estado === "cancelada") return `Cancelada el ${texto}`;
  return texto;
}

async function cargarMisReservas() {
  const data = await api("/api/reservas");
  reservasCache = data.reservas;
  if (!data.reservas.length) {
    ui.listaMisReservas.innerHTML = "<p class='muted'>Todavía no tenés solicitudes.</p>";
    return;
  }
  ui.listaMisReservas.innerHTML = data.reservas
    .map((r) => `
      <button type="button" class="reserva-item" data-detalle="${r.id}">
        <div>
          <strong>${escapar(r.aula_nombre)}</strong>
          <div class="muted">${escapar(r.fecha)} · ${escapar(etiquetaModulo(r.modulo_horario))}</div>
          <div>${escapar(r.materia_motivo)}</div>
        </div>
        ${badge(r.estado)}
      </button>`)
    .join("");
}

function abrirDetalle(id) {
  const reserva = reservasCache.find((r) => String(r.id) === String(id));
  if (!reserva) return;
  detalleActual = reserva;
  $("#det-espacio").textContent = reserva.aula_nombre;
  $("#det-fecha").textContent = reserva.fecha;
  $("#det-modulo").textContent = etiquetaModulo(reserva.modulo_horario);
  $("#det-motivo").textContent = reserva.materia_motivo;
  $("#det-estado").innerHTML = badge(reserva.estado);
  const fila = $("#det-rechazo-fila");
  if (reserva.estado === "rechazada") {
    fila.hidden = false;
    $("#det-rechazo").textContent = reserva.motivo_rechazo || "Sin motivo informado.";
  } else {
    fila.hidden = true;
  }
  $("#det-respuesta").textContent = fechaRespuesta(reserva.respondido_en, reserva.estado);
  const cancelar = $("#btn-cancelar-solicitud");
  if (reserva.estado === "pendiente") mostrar(cancelar);
  else ocultar(cancelar);
  setMensaje($("#detalle-mensaje"), "");
  $("#dialogo-detalle").showModal();
}

ui.listaMisReservas.addEventListener("click", (ev) => {
  const card = ev.target.closest("[data-detalle]");
  if (!card) return;
  abrirDetalle(card.dataset.detalle);
});

$("#cerrar-detalle").addEventListener("click", () => $("#dialogo-detalle").close());

$("#btn-cancelar-solicitud").addEventListener("click", async () => {
  if (!detalleActual) return;
  try {
    await api("/api/reservas/cancelar", {
      method: "POST",
      body: JSON.stringify({ id: detalleActual.id }),
    });
    $("#dialogo-detalle").close();
    setMensaje(ui.reservaMensaje, "Solicitud cancelada. El horario volvió a quedar libre.", "ok");
    await cargarAulas();
    await cargarMisReservas();
    await cargarAvisos();
  } catch (err) {
    setMensaje($("#detalle-mensaje"), err.message, "error");
  }
});

async function cargarSolicitudes() {
  const data = await api("/api/reservas");
  if (!data.reservas.length) {
    ui.tablaSolicitudes.innerHTML = `<tr><td colspan="7">No hay solicitudes para este espacio.</td></tr>`;
    return;
  }
  ui.tablaSolicitudes.innerHTML = data.reservas
    .map((r) => {
      const acciones = r.estado === "pendiente"
        ? `<div class="acciones">
             <button class="btn btn-ok btn-sm" data-accion="aprobada" data-id="${r.id}">Aprobar</button>
             <button class="btn btn-danger btn-sm" data-accion="rechazada" data-id="${r.id}">Rechazar</button>
           </div>`
        : "—";
      return `<tr>
        <td>${escapar(r.fecha)}</td>
        <td>${escapar(etiquetaModulo(r.modulo_horario))}</td>
        <td>${escapar(r.aula_nombre)}</td>
        <td>${escapar(r.usuario_nombre)}<br><span class="muted">${escapar(r.usuario_email)}</span></td>
        <td>${escapar(r.materia_motivo)}</td>
        <td>${badge(r.estado)}</td>
        <td>${acciones}</td>
      </tr>`;
    })
    .join("");
}

ui.tablaSolicitudes.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("button[data-accion]");
  if (!btn) return;
  if (btn.dataset.accion === "rechazada") {
    $("#rechazo-id").value = btn.dataset.id;
    $("#rechazo-motivo").value = "";
    setMensaje($("#rechazo-mensaje"), "");
    $("#dialogo-rechazo").showModal();
    return;
  }
  try {
    await api("/api/reservas/estado", {
      method: "POST",
      body: JSON.stringify({ id: Number(btn.dataset.id), estado: "aprobada", motivo: "" }),
    });
    setMensaje(ui.encargadoMensaje, "Reserva aprobada. El espacio quedó ocupado.", "ok");
    await cargarAulas();
    await cargarSolicitudes();
    await cargarAvisos();
  } catch (err) {
    setMensaje(ui.encargadoMensaje, err.message, "error");
  }
});

$("#cerrar-rechazo").addEventListener("click", () => $("#dialogo-rechazo").close());

$("#form-rechazo").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const motivo = $("#rechazo-motivo").value.trim();
  if (motivo.length < 4) {
    setMensaje($("#rechazo-mensaje"), "Escribí el motivo del rechazo.", "error");
    return;
  }
  try {
    await api("/api/reservas/estado", {
      method: "POST",
      body: JSON.stringify({
        id: Number($("#rechazo-id").value),
        estado: "rechazada",
        motivo,
      }),
    });
    $("#dialogo-rechazo").close();
    setMensaje(ui.encargadoMensaje, "Solicitud rechazada. El profesor va a ver el motivo.", "ok");
    await cargarAulas();
    await cargarSolicitudes();
    await cargarAvisos();
  } catch (err) {
    setMensaje($("#rechazo-mensaje"), err.message, "error");
  }
});

function htmlReportes(reportes, puedeCerrar) {
  if (!reportes.length) return "<p class='muted'>No hay reportes.</p>";
  return reportes.map((r) => `
    <article class="reserva-item">
      <div>
        <strong>${escapar(TIPO_PROBLEMA[r.tipo] || r.tipo)} · ${escapar(r.aula_nombre)}</strong>
        <div>${escapar(r.descripcion)}</div>
        <div class="muted">${escapar(r.usuario_nombre || "")}</div>
      </div>
      <div class="acciones">
        ${badge(r.estado)}
        ${puedeCerrar && r.estado === "abierto" ? `<button type="button" class="btn btn-ok btn-sm" data-resolver="${r.id}">Marcar resuelto</button>` : ""}
      </div>
    </article>`).join("");
}

async function cargarReportes() {
  const data = await api("/api/reportes");
  const html = htmlReportes(data.reportes, false);
  const htmlCerrar = htmlReportes(data.reportes, true);
  if (usuarioActual.rol === "profesor") ui.listaMisReportes.innerHTML = html;
  if (ROLES_RESPONSABLE.has(usuarioActual.rol)) ui.listaReportesEspacio.innerHTML = htmlCerrar;
  if (usuarioActual.rol === "administrador") ui.listaReportesAdmin.innerHTML = html;
}

function abrirReporte(idAula, nombre) {
  ui.reporteAula.value = idAula;
  ui.reporteEspacio.textContent = nombre;
  setMensaje(ui.reporteMensaje, "");
  ui.dialogo.showModal();
}

$("#cerrar-reporte").addEventListener("click", () => ui.dialogo.close());

ui.formReporte.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ui.formReporte);
  try {
    await api("/api/reportes", {
      method: "POST",
      body: JSON.stringify({
        id_aula: Number(fd.get("id_aula")),
        tipo: fd.get("tipo"),
        descripcion: fd.get("descripcion"),
      }),
    });
    ui.dialogo.close();
    ui.formReporte.reset();
    await cargarReportes();
    await cargarAvisos();
  } catch (err) {
    setMensaje(ui.reporteMensaje, err.message, "error");
  }
});

document.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("[data-resolver]");
  if (!btn) return;
  try {
    await api("/api/reportes/estado", {
      method: "POST",
      body: JSON.stringify({ id: Number(btn.dataset.resolver) }),
    });
    await cargarReportes();
    await cargarAvisos();
  } catch (err) {
    setMensaje(ui.encargadoMensaje, err.message, "error");
  }
});

async function cargarProfesores() {
  const data = await api("/api/profesores");
  if (!data.profesores.length) {
    ui.listaProfesores.innerHTML = "<p class='muted'>Todavía no hay profesores.</p>";
    return;
  }
  ui.listaProfesores.innerHTML = data.profesores
    .map((p) => `
      <article class="reserva-item">
        <div><strong>${escapar(p.nombre)}</strong><div class="muted">${escapar(p.email)}</div></div>
        <span class="badge badge-disponible">Profesor</span>
      </article>`)
    .join("");
}

ui.formProfesor.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ui.formProfesor);
  try {
    await api("/api/profesores", {
      method: "POST",
      body: JSON.stringify({
        nombre: fd.get("nombre"),
        email: fd.get("email"),
        password: fd.get("password"),
      }),
    });
    setMensaje(ui.adminMensaje, "Profesor guardado. Ya puede iniciar sesión.", "ok");
    ui.formProfesor.reset();
    await cargarProfesores();
  } catch (err) {
    setMensaje(ui.adminMensaje, err.message, "error");
  }
});

async function cargarDashboard() {
  if (!ui.filtroFecha.value) ui.filtroFecha.value = hoyISO();
  if (!turnosCache.length) await cargarModulos();
  await cargarAulas();
  await cargarReportes();
  await cargarAvisos();
  if (ROLES_RESPONSABLE.has(usuarioActual.rol)) await cargarSolicitudes();
  else if (usuarioActual.rol === "administrador") await cargarProfesores();
  else await cargarMisReservas();
}

function claveLeidas() {
  return `edureserva-leidas-${usuarioActual?.id || 0}`;
}

function idsLeidos() {
  try {
    return JSON.parse(localStorage.getItem(claveLeidas()) || "[]");
  } catch {
    return [];
  }
}

function guardarLeidos(ids) {
  localStorage.setItem(claveLeidas(), JSON.stringify([...new Set(ids)]));
}

function cantidadNoLeidas() {
  const leidas = new Set(idsLeidos());
  return avisosCache.filter((a) => !leidas.has(a.id)).length;
}

function pintarCuenta(cantidad) {
  if (cantidad > 0) {
    ui.campanaCuenta.hidden = false;
    ui.campanaCuenta.classList.remove("hidden");
    ui.campanaCuenta.textContent = cantidad > 9 ? "9+" : String(cantidad);
  } else {
    ui.campanaCuenta.hidden = true;
    ui.campanaCuenta.classList.add("hidden");
  }
  ui.btnCampana.classList.toggle("tiene-avisos", cantidad > 0);
}

function htmlAviso(a, leida) {
  const claseBadge = a.tipo === "problema" ? "badge-pendiente" : a.tipo === "respuesta" ? "badge-disponible" : "badge-ocupado";
  return `
    <article class="reserva-item aviso-item ${a.urgente ? "es-urgente" : ""} ${leida ? "es-leida" : ""}">
      <div>
        <strong>${escapar(a.titulo)}</strong>
        <div>${escapar(a.detalle)}</div>
      </div>
      <span class="badge ${claseBadge}">${escapar(a.tipo)}</span>
    </article>`;
}

function pintarAvisos() {
  const leidas = new Set(idsLeidos());
  const noLeidas = cantidadNoLeidas();
  pintarCuenta(noLeidas);
  ui.avisosContador.textContent = noLeidas ? `${noLeidas} sin leer` : "Todas leídas";
  if (!avisosCache.length) {
    ui.listaAvisos.innerHTML = "<p class='muted'>No hay novedades recientes.</p>";
    ui.listaCampana.innerHTML = "<p class='muted'>No hay notificaciones.</p>";
    return;
  }
  ui.listaAvisos.innerHTML = avisosCache.map((a) => htmlAviso(a, leidas.has(a.id))).join("");
  ui.listaCampana.innerHTML = avisosCache
    .map((a) => `
      <button type="button" class="campana-item ${leidas.has(a.id) ? "es-leida" : ""}" data-aviso="${escapar(a.id)}">
        <strong>${escapar(a.titulo)}</strong>
        <span>${escapar(a.detalle)}</span>
      </button>`)
    .join("");
}

async function cargarAvisos() {
  const data = await api("/api/notificaciones");
  avisosCache = data.notificaciones || [];
  pintarAvisos();
}

function marcarLeidas(ids) {
  guardarLeidos([...idsLeidos(), ...ids]);
  pintarAvisos();
}

function cerrarCampana() {
  ocultar(ui.panelCampana);
  ui.btnCampana.setAttribute("aria-expanded", "false");
}

function abrirCampana() {
  const abierto = !ui.panelCampana.hidden;
  if (abierto) {
    cerrarCampana();
    return;
  }
  mostrar(ui.panelCampana);
  ui.btnCampana.setAttribute("aria-expanded", "true");
}

ui.btnCampana.addEventListener("click", (ev) => {
  ev.stopPropagation();
  abrirCampana();
});

$("#marcar-leidas").addEventListener("click", (ev) => {
  ev.stopPropagation();
  marcarLeidas(avisosCache.map((a) => a.id));
});

$("#marcar-leidas-tarjeta").addEventListener("click", () => {
  marcarLeidas(avisosCache.map((a) => a.id));
});

ui.listaCampana.addEventListener("click", (ev) => {
  const item = ev.target.closest("[data-aviso]");
  if (!item) return;
  marcarLeidas([item.dataset.aviso]);
});

document.addEventListener("click", (ev) => {
  if (!ev.target.closest(".campana-wrap")) cerrarCampana();
});

(async function iniciar() {
  try {
    const data = await api("/api/sesion");
    if (data.autenticado) entrar(data.usuario);  
  } catch {
    /* sin sesión */
  }
})();
