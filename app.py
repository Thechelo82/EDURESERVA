"""
EDURESERVA — servidor Flask conectado a Supabase (Postgres).

Qué hace este archivo:
- Sirve la página (login + paneles por rol)
- Llama a las funciones SQL de Supabase (no usa SQLite)
- Traduce los errores de negocio a HTTP 400 / 401 / 403

Las cuentas, aulas y reservas viven en el proyecto Supabase
https://xiohuewlfgqclefspktd.supabase.co  (base edu.reserva / esquema public).
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

from flask import Flask, jsonify, request, send_from_directory, session

# ---------------------------------------------------------------------------
# Conexión a Supabase. Se puede pisar con variables de entorno en otra PC.
# La clave es la publishable/anon: las tablas tienen RLS y la lógica
# sensible corre en funciones SQL (security definer).
# ---------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://xiohuewlfgqclefspktd.supabase.co/rest/v1/").rstrip("/")
#https://xiohuewlfgqclefspktd.supabase.co
SUPABASE_KEY = os.environ.get(
    "SUPABASE_KEY",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhpb2h1ZXdsZmdxY2xlZnNwa3RkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNTg4OTksImV4cCI6MjEwOTkzNDg5OX0.jRvaEEac8p8JzDXUy6LaOl4RH65DkFzc3wJuw9Kw9kc",
)
#sb_publishable_8YtKOIJ-wHYeOj7dL41pAg_S2KTd4oc
# Los módulos dependen del turno. El id es el que se guarda en Supabase.
TURNOS = [
    {
        "id": "manana",
        "etiqueta": "Turno mañana",
        "modulos": [
            {"id": "MAN1", "etiqueta": "1ª", "horario": "7:30 a 8:10"},
            {"id": "MAN2", "etiqueta": "2ª", "horario": "8:10 a 8:50"},
            {"id": "MAN3", "etiqueta": "3ª", "horario": "8:50 a 9:30"},
            {"id": "MAN4", "etiqueta": "4ª", "horario": "9:40 a 10:20"},
            {"id": "MAN5", "etiqueta": "5ª", "horario": "10:20 a 11:00"},
            {"id": "MAN6", "etiqueta": "6ª", "horario": "11:10 a 11:50"},
            {"id": "MAN7", "etiqueta": "7ª", "horario": "11:50 a 12:30"},
        ],
    },
    {
        "id": "tarde",
        "etiqueta": "Turno tarde",
        "modulos": [
            {"id": "TAR1", "etiqueta": "1ª hora", "horario": "13:30 a 14:10"},
            {"id": "TAR2", "etiqueta": "2ª hora", "horario": "14:10 a 14:50"},
            {"id": "TAR3", "etiqueta": "3ª hora", "horario": "15:00 a 15:40"},
            {"id": "TAR4", "etiqueta": "4ª hora", "horario": "15:40 a 16:20"},
            {"id": "TAR5", "etiqueta": "5ª hora", "horario": "16:30 a 17:10"},
            {"id": "TAR6", "etiqueta": "6ª hora", "horario": "17:10 a 17:50"},
        ],
    },
]
MODULOS_HORARIO = [modulo for turno in TURNOS for modulo in turno["modulos"]]

app = Flask(__name__, static_folder=BASE_DIR, static_url_path="")
app.secret_key = os.environ.get("EDURESERVA_SECRET", "edureserva-dev-secret-cambiar")
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")


def rpc(funcion: str, payload: dict) -> dict:
    """Ejecuta una función public.edureserva_* vía la API REST de Supabase."""
    url = f"{SUPABASE_URL}/rest/v1/rpc/{funcion}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {SUPABASE_KEY}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            cuerpo = resp.read().decode("utf-8") or "{}"
            data = json.loads(cuerpo)
    except urllib.error.HTTPError as exc:
        detalle = exc.read().decode("utf-8", errors="replace")
        return {"ok": False, "error": f"Supabase respondió {exc.code}. {detalle[:240]}"}
    except urllib.error.URLError as exc:
        return {"ok": False, "error": f"No hay conexión con Supabase. Revisá internet. ({exc.reason})"}

    if isinstance(data, dict):
        return data
    return {"ok": False, "error": "Respuesta inesperada de Supabase."}


def responder(data: dict, ok_status: int = 200):
    """Convierte el JSON de la función SQL en el código HTTP que espera el frontend."""
    if data.get("ok"):
        return jsonify(data), ok_status
    mensaje = str(data.get("error", ""))
    if "Credenciales" in mensaje or "Sesión" in mensaje:
        codigo = 401
    elif mensaje.startswith("Solo "):
        codigo = 403
    else:
        codigo = 400
    return jsonify({"ok": False, "error": mensaje or "No se pudo completar la operación."}), codigo


def token_actual() -> str:
    return str(session.get("token") or "")


# ---------------------------------------------------------------------------
# Páginas
# ---------------------------------------------------------------------------
@app.get("/")
def index():
    """Página única: login y, después, el panel según el rol."""
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/api/modulos")
def api_modulos():
    """Turnos y, dentro de cada uno, sus módulos horarios."""
    return jsonify({"ok": True, "turnos": TURNOS, "modulos": MODULOS_HORARIO})


def armar_notificaciones(rol: str, reservas: list, reportes: list) -> list[dict]:
    """Arma avisos recientes según el rol: solicitudes, respuestas y problemas."""
    tipos_problema = {
        "computadora": "computadora",
        "proyector": "proyector",
        "mobiliario": "sillas o mesas",
        "internet": "conexión a Internet",
        "otro": "un problema",
    }
    avisos: list[dict] = []
    es_responsable = rol in ("responsable", "responsable_biblioteca", "responsable_auditorio")

    for reserva in reservas:
        estado = reserva.get("estado")
        aula = reserva.get("aula_nombre") or "un espacio"
        fecha = reserva.get("fecha") or ""
        motivo = reserva.get("materia_motivo") or ""
        creado = reserva.get("creado_en") or fecha
        docente = reserva.get("usuario_nombre") or "Un profesor"
        if es_responsable and estado == "pendiente":
            avisos.append({
                "id": f"res-{reserva.get('id')}",
                "tipo": "solicitud",
                "titulo": f"Nueva solicitud en {aula}",
                "detalle": f"{docente} pidió {aula} el {fecha}. {motivo}".strip(),
                "cuando": creado,
                "urgente": True,
            })
        elif rol == "administrador" and estado == "pendiente":
            avisos.append({
                "id": f"res-{reserva.get('id')}",
                "tipo": "solicitud",
                "titulo": f"Solicitud pendiente en {aula}",
                "detalle": f"{docente} · {fecha}. {motivo}".strip(),
                "cuando": creado,
                "urgente": True,
            })
        elif rol == "profesor":
            if estado == "pendiente":
                avisos.append({
                    "id": f"res-{reserva.get('id')}",
                    "tipo": "solicitud",
                    "titulo": f"Tu reserva de {aula} está pendiente",
                    "detalle": f"{fecha}. Esperando confirmación.",
                    "cuando": creado,
                    "urgente": False,
                })
            elif estado == "aprobada":
                avisos.append({
                    "id": f"res-{reserva.get('id')}",
                    "tipo": "respuesta",
                    "titulo": f"Aprobaron tu reserva de {aula}",
                    "detalle": f"{fecha}. {motivo}".strip(),
                    "cuando": creado,
                    "urgente": True,
                })
            elif estado == "rechazada":
                rechazo = reserva.get("motivo_rechazo") or "Sin motivo indicado."
                avisos.append({
                    "id": f"res-{reserva.get('id')}",
                    "tipo": "respuesta",
                    "titulo": f"Rechazaron tu reserva de {aula}",
                    "detalle": rechazo,
                    "cuando": creado,
                    "urgente": True,
                })

    for reporte in reportes:
        aula = reporte.get("aula_nombre") or "un espacio"
        tipo = tipos_problema.get(reporte.get("tipo"), "un problema")
        desc = reporte.get("descripcion") or ""
        creado = reporte.get("creado_en") or ""
        quien = reporte.get("usuario_nombre") or "Alguien"
        estado = reporte.get("estado")
        if es_responsable and estado == "abierto":
            avisos.append({
                "id": f"rep-{reporte.get('id')}",
                "tipo": "problema",
                "titulo": f"Problema en {aula}: {tipo}",
                "detalle": f"{quien}: {desc}",
                "cuando": creado,
                "urgente": True,
            })
        elif rol == "administrador" and estado == "abierto":
            avisos.append({
                "id": f"rep-{reporte.get('id')}",
                "tipo": "problema",
                "titulo": f"Problema abierto en {aula}",
                "detalle": f"{tipo}. {desc}",
                "cuando": creado,
                "urgente": True,
            })
        elif rol == "profesor":
            if estado == "abierto":
                avisos.append({
                    "id": f"rep-{reporte.get('id')}",
                    "tipo": "problema",
                    "titulo": f"Tu reporte de {aula} está abierto",
                    "detalle": desc,
                    "cuando": creado,
                    "urgente": False,
                })
            else:
                avisos.append({
                    "id": f"rep-{reporte.get('id')}",
                    "tipo": "problema",
                    "titulo": f"Marcaron resuelto tu reporte de {aula}",
                    "detalle": desc,
                    "cuando": creado,
                    "urgente": True,
                })

    avisos.sort(key=lambda item: str(item.get("cuando") or ""), reverse=True)
    return avisos[:12]


@app.get("/api/notificaciones")
def api_notificaciones():
    """Avisos recientes de solicitudes y problemas, filtrados por rol."""
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    reservas_data = rpc("edureserva_reservas", {"p_token": token_actual()})
    reportes_data = rpc("edureserva_reportes", {"p_token": token_actual()})
    if not reservas_data.get("ok"):
        return responder(reservas_data)
    if not reportes_data.get("ok"):
        return responder(reportes_data)
    usuario = session.get("usuario") or {}
    avisos = armar_notificaciones(
        str(usuario.get("rol") or ""),
        reservas_data.get("reservas") or [],
        reportes_data.get("reportes") or [],
    )
    pendientes = sum(1 for a in avisos if a.get("urgente"))
    return jsonify({"ok": True, "notificaciones": avisos, "cantidad": pendientes})


@app.get("/api/sesion")
def api_sesion():
    """Recupera el usuario guardado en la cookie de Flask."""
    usuario = session.get("usuario")
    if not usuario or not token_actual():
        return jsonify({"ok": True, "autenticado": False})
    return jsonify({"ok": True, "autenticado": True, "usuario": usuario})


# ---------------------------------------------------------------------------
# Acceso
# ---------------------------------------------------------------------------
@app.post("/api/login")
def api_login():
    """Valida correo y contraseña contra Supabase y abre la sesión local."""
    datos = request.get_json(silent=True) or {}
    data = rpc("edureserva_login", {
        "p_email": str(datos.get("email", "")).strip(),
        "p_password": str(datos.get("password", "")),
    })
    if not data.get("ok"):
        return responder(data)
    session["token"] = data["token"]
    session["usuario"] = data["usuario"]
    return jsonify({"ok": True, "usuario": data["usuario"]})


@app.post("/api/logout")
def api_logout():
    if token_actual():
        rpc("edureserva_logout", {"p_token": token_actual()})
    session.clear()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Aulas y reservas (la regla anti-duplicado está en la función SQL)
# ---------------------------------------------------------------------------
@app.get("/api/aulas")
def api_aulas():
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    fecha = str(request.args.get("fecha", "")).strip()
    modulo = str(request.args.get("modulo", "MAN1")).strip()
    data = rpc("edureserva_aulas", {
        "p_token": token_actual(),
        "p_fecha": fecha,
        "p_modulo": modulo,
    })
    if not data.get("ok"):
        return responder(data)
    return jsonify({"ok": True, "fecha": fecha, "modulo": modulo, "aulas": data.get("aulas", [])})


@app.post("/api/reservar")
def api_reservar():
    """
    Solo un profesor puede solicitar. Si el aula ya tiene una reserva
    pendiente o aprobada en esa fecha y módulo, Supabase devuelve error
    y esta ruta responde HTTP 400.
    """
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    datos = request.get_json(silent=True) or {}
    try:
        id_aula = int(datos.get("id_aula"))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Aula inválida."}), 400
    data = rpc("edureserva_reservar", {
        "p_token": token_actual(),
        "p_id_aula": id_aula,
        "p_fecha": str(datos.get("fecha", "")).strip(),
        "p_modulo": str(datos.get("modulo_horario", "")).strip(),
        "p_motivo": str(datos.get("materia_motivo", "")).strip(),
    })
    return responder(data, ok_status=201)


@app.get("/api/reservas")
def api_reservas():
    """Profesor: las suyas. Responsable y administrador: todas."""
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    data = rpc("edureserva_reservas", {"p_token": token_actual()})
    if not data.get("ok"):
        return responder(data)
    return jsonify({"ok": True, "reservas": data.get("reservas", []), "modulos": MODULOS_HORARIO})


@app.post("/api/reservas/estado")
def api_reservas_estado():
    """Solo el responsable del aula digital aprueba o rechaza."""
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    datos = request.get_json(silent=True) or {}
    try:
        id_reserva = int(datos.get("id"))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Identificador de reserva inválido."}), 400
    data = rpc("edureserva_cambiar_estado", {
        "p_token": token_actual(),
        "p_id": id_reserva,
        "p_estado": str(datos.get("estado", "")).strip().lower(),
        "p_motivo": str(datos.get("motivo", "")).strip(),
    })
    return responder(data)


@app.post("/api/reservas/cancelar")
def api_cancelar_reserva():
    """El profesor cancela su solicitud solo mientras sigue pendiente."""
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    datos = request.get_json(silent=True) or {}
    try:
        id_reserva = int(datos.get("id"))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Identificador de reserva inválido."}), 400
    data = rpc("edureserva_cancelar", {
        "p_token": token_actual(),
        "p_id": id_reserva,
    })
    return responder(data)


# ---------------------------------------------------------------------------
# Cuentas: solo el administrador registra profesores nuevos
# ---------------------------------------------------------------------------
@app.get("/api/profesores")
def api_profesores():
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    data = rpc("edureserva_profesores", {"p_token": token_actual()})
    if not data.get("ok"):
        return responder(data)
    return jsonify({"ok": True, "profesores": data.get("profesores", [])})


@app.post("/api/profesores")
def api_crear_profesor():
    """Guarda un profesor nuevo en Supabase (tabla usuarios)."""
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    datos = request.get_json(silent=True) or {}
    data = rpc("edureserva_crear_profesor", {
        "p_token": token_actual(),
        "p_nombre": str(datos.get("nombre", "")).strip(),
        "p_email": str(datos.get("email", "")).strip(),
        "p_password": str(datos.get("password", "")),
    })
    return responder(data, ok_status=201)


# ---------------------------------------------------------------------------
# Reportes de problemas del espacio o de sus equipos
# ---------------------------------------------------------------------------
@app.get("/api/reportes")
def api_reportes():
    """Profesor: los suyos. Responsable: los de su espacio. Admin: todos."""
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    data = rpc("edureserva_reportes", {"p_token": token_actual()})
    if not data.get("ok"):
        return responder(data)
    return jsonify({"ok": True, "reportes": data.get("reportes", [])})


@app.post("/api/reportes")
def api_reportar():
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    datos = request.get_json(silent=True) or {}
    try:
        id_aula = int(datos.get("id_aula"))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Espacio inválido."}), 400
    data = rpc("edureserva_reportar", {
        "p_token": token_actual(),
        "p_id_aula": id_aula,
        "p_tipo": str(datos.get("tipo", "")).strip().lower(),
        "p_descripcion": str(datos.get("descripcion", "")).strip(),
    })
    return responder(data, ok_status=201)


@app.post("/api/reportes/estado")
def api_resolver_reporte():
    """El responsable del espacio marca el problema como resuelto."""
    if not token_actual():
        return jsonify({"ok": False, "error": "Debes iniciar sesión."}), 401
    datos = request.get_json(silent=True) or {}
    try:
        id_reporte = int(datos.get("id"))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Reporte inválido."}), 400
    data = rpc("edureserva_resolver_reporte", {
        "p_token": token_actual(),
        "p_id": id_reporte,
    })
    return responder(data)


if __name__ == "__main__":
    # host 0.0.0.0 permite abrir la página desde otro dispositivo de la misma red
    app.run(host="0.0.0.0", port=5000, debug=True)
