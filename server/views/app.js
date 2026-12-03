
var $ = function (i) {
    return document.getElementById(i);
};


var MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

var sesion = null;

function api(url, opts) {
    return fetch(url, Object.assign({ credentials: "same-origin" }, opts)).then(
        function (r) {
            return r
                .json()
                .catch(function () {
                    return {};
                })
                .then(function (data) {
                    if (!r.ok) {
                        var err = new Error(data.error || "No se pudo completar la operación.");
                        err.status = r.status;
                        err.permisoManual = data.permisoManual;
                        throw err;
                    }
                    return data;
                });
        },
        function () {
            var err = new Error("No hay conexión con el servidor.");
            err.status = 0;
            throw err;
        }
    );
}

function fecha(s) {
    if (!s) return "—";
    var p = s.split("-");
    return +p[2] + " " + MESES[+p[1] - 1] + " " + p[0];
}

function telFmt(t) {
    return t ? t.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3") : "—";
}

function sinTildes(t) {
    return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function adaptar(d) {
    var p = d.postulante;

    d.etapas.forEach(function (e) {
        for (var i = 0; i < rows.length; i++) {
            if (rows[i][0] === e.codigo) {
                rows[i][1] = e.nombre;
                rows[i][2] = e.descripcion;
                rows[i][3] = e.fecha ? fecha(e.fecha) : "—";
                rows[i][4] = e.estado;
            }
        }
    });

    var pg = d.pago;

    return {
        dni: p.dni,
        nombres: p.nombres,
        apellidos: p.apellidos,
        email: p.email,
        emailPersonal: p.emailPersonal,
        tel: telFmt(p.telefono),
        id: p.id,
        codigo: p.codigo,
        reenvios: Number(p.reenvios) || 0,
        estadoDocumentos: p.estadoDocumentos || "Pendiente",
        observacionDocumentos: p.observacionDocumentos || "",
        conv: p.convocatoria,
        modalidad: p.modalidad,
        escuela: p.escuela,
        area: p.area ? p.areaCodigo + " · " + p.area : "—",
        turno: p.turno ? p.turno + " · " + fecha(p.fechaExamen) + ", " + p.horaInicio : "—",
        foto: "/api/me/foto?u=" + p.id,
        ticket: d.ticket || null,
        payRef: pg ? pg.referencia : "",
        payDate: pg ? fecha(pg.fecha) : "",
        payMonto: pg ? pg.monto : "",
    };
}

var regData = {};

function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[c];
    });
}

function toast(t) {
    var e = $("toast");
    e.textContent = t;
    e.classList.remove("hidden");

    clearTimeout(toast.h);

    toast.h = setTimeout(function () {
        e.classList.add("hidden");
    }, 3600);
}

function fld(w, m, msg) {
    w.classList.toggle("err", !!msg);
    m.textContent = msg || "";
}

function lt(n) {
    $("lf").classList.toggle("hidden", n != 1);
    $("regWizard").classList.toggle("hidden", n != 2);

    $("lt1").classList.toggle("on", n == 1);
    $("lt2").classList.toggle("on", n == 2);

    if (n == 2) {
        wizardStep(1);
    }
}

$("lt1").onclick = function () {
    lt(1);
};

$("lt2").onclick = function () {
    lt(2);
};

function wizardStep(step) {
    $("rf1").classList.toggle("hidden", step != 1);
    $("rf2").classList.toggle("hidden", step != 2);
    $("rf3").classList.toggle("hidden", step != 3);

    var steps = ["wz1", "wz2", "wz3"];

    steps.forEach(function (id, i) {
        var el = $(id);
        el.classList.remove("active", "done");

        if (i + 1 < step) {
            el.classList.add("done");
        } else if (i + 1 === step) {
            el.classList.add("active");
        }
    });
}

$("lf").addEventListener("submit", function (e) {
    e.preventDefault();

    var em = $("em").value.trim().toLowerCase(),
        pw = $("pw").value,
        ok = true;

    if (!em) {
        fld($("emw"), $("eme"), "Ingresa tu correo institucional.");
        ok = false;
    } else if (
        !/^[^\s@]+@alumnos\.unp\.edu\.pe$/.test(em)
    ) {
        fld(
            $("emw"),
            $("eme"),
            "Usa un correo válido @alumnos.unp.edu.pe."
        );
        ok = false;
    } else {
        fld($("emw"), $("eme"), "");
    }

    if (!pw) {
        fld($("pww"), $("pwe"), "Ingresa tu contraseña.");
        ok = false;
    } else {
        fld($("pww"), $("pwe"), "");
    }

    if (!ok) return;

    var btn = $("lf").querySelector("button[type=submit]");
    btn.disabled = true;

    api("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: em, password: pw })
    })
        .then(function (d) {
            enter(adaptar(d));
        })
        .catch(function (err) {
            if (err.status === 401 || err.status === 403) fld($("pww"), $("pwe"), err.message);
            else toast(err.message);
        })
        .then(function () {
            btn.disabled = false;
        });
});

$("forgot").onclick = function () {
    toast(
        "La recuperación de contraseña aún no está habilitada."
    );
};

function enter(s) {
    sesion = s;

    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");

    window.scrollTo(0, 0);

    $("hi").textContent = "Hola, " + s.nombres.split(" ")[0];
    $("sn").textContent = s.nombres + " " + s.apellidos;

    var av = $("av");

    if (s.foto) {
        av.innerHTML = '<img alt="" src="' + esc(s.foto) + '">';
    } else {
        av.textContent = (
            s.nombres[0] + s.apellidos[0]
        ).toUpperCase();
    }

    var d = [
        ["DNI", s.dni],
        ["Teléfono", s.tel],
        ["Correo institucional", s.email],
        ["Correo personal", s.emailPersonal || "—"],
        ["Código de postulante", s.codigo],
        ["Convocatoria", s.conv],
        ["Modalidad", s.modalidad],
        ["Escuela profesional", s.escuela || "—"],
        ["Área", s.area],
        ["Turno del examen", s.turno]
    ];

    $("sd").innerHTML = d
        .map(function (x) {
            return (
                '<div class="kv">' +
                '<b>' +
                x[0] +
                '</b>' +
                '<span>' +
                esc(x[1]) +
                '</span>' +
                '</div>'
            );
        })
        .join("");

    renderDocumentos(s);
    renderTicket(s);
    render();
}

$("out").onclick = function () {
    api("/api/logout", { method: "POST" }).catch(function () { });
    sesion = null;
    regData = {};

    $("app").classList.add("hidden");
    $("login").classList.remove("hidden");

    $("pw").value = "";

    lt(1);

    window.scrollTo(0, 0);
};

$("bell").onclick = function () {
    toast(
        sesion && sesion.ticket
            ? "Tu ticket " + sesion.ticket.codigo + " está emitido: aula " + sesion.ticket.aula + ", asiento " + sesion.ticket.asiento + "."
            : sesion && sesion.estadoDocumentos === "Observado"
                ? "Admisión observó tus documentos. Revisa la observación y vuelve a enviarlos."
                : rows[3][4] !== "Pendiente"
            ? "La confirmación de la etapa del ticket está registrada."
            : rows[1][4] === "Validado"
                ? "Tu pago simulado está registrado. La emisión del ticket sigue pendiente."
                : "Aún no registramos el pago de tu inscripción."
    );
};

var rows = [
    [
        "P01",
        "Registro básico",
        "Nombres, apellidos y correo personal",
        "—",
        "Pendiente",
        ""
    ],
    [
        "P02",
        "Pago de inscripción",
        "Registro de pago simulado",
        "—",
        "Pendiente",
        "Descargar comprobante"
    ],
    [
        "P03",
        "Registro completo y verificación",
        "DNI, foto y datos de identidad",
        "—",
        "Pendiente",
        ""
    ],
    [
        "P04",
        "Confirmación y ticket digital",
        "QR, aula, pabellón y puerta de ingreso",
        "—",
        "Pendiente",
        ""
    ]
];

function chip(s) {
    var estado = esc(s);
    return '<span class="chip c-' + estado.replace(/[^A-Za-z]/g, "") + '">' + estado + "</span>";
}

function render() {
    $("tb").innerHTML = rows
        .map(function (r) {
            var dis = r[4] === "Pendiente" ? " disabled" : "";

            return (
                "<tr>" +
                '<td class="pid">' +
                esc(r[0]) +
                "</td>" +
                "<td><b>" +
                esc(r[1]) +
                "</b><small>" +
                esc(r[2]) +
                "</small></td>" +
                "<td>" +
                esc(r[3]) +
                "</td>" +
                "<td>" +
                chip(r[4]) +
                "</td>" +
                "<td>" +
                (r[5]
                    ? '<button class="act" data-action="receipt"' + dis + '>Descargar comprobante</button>'
                    : "—") +
                "</td>" +
                "</tr>"
            );
        })
        .join("");

    var lab = ["Registro", "Pago", "Verificación", "Ticket"];

    $("steps").innerHTML = rows
        .map(function (r, i) {
            return (
                '<div class="st' +
                (r[4] !== "Pendiente" ? " d" : "") +
                '"><em>' +
                (i + 1) +
                "</em>" +
                lab[i] +
                "</div>"
            );
        })
        .join("");

    $("hs").innerHTML =
        '<tr><td><b>Pago</b></td><td>Inscripción<small>Pago simulado · S/ ' +
        (sesion && sesion.payMonto ? Number(sesion.payMonto).toFixed(2) : "400.00") +
        '</small></td><td>' + esc(rows[1][3]) + '</td><td>' +
        chip(rows[1][4]) +
        '</td><td><button class="act" data-action="receipt"' +
        (rows[1][4] === "Pendiente" ? " disabled" : "") +
        '>Descargar comprobante</button></td></tr>' +
        '<tr><td><b>Ticket</b></td><td>Ticket digital<small>' +
        (sesion && sesion.ticket ? esc(sesion.ticket.codigo + " · " + sesion.ticket.aula) : "Emisión pendiente") +
        '</small></td><td>' + esc(rows[3][3]) + '</td><td>' +
        chip(rows[3][4]) +
        '</td><td><button class="act" data-action="ticket"' + (sesion && sesion.ticket ? "" : " disabled") +
        '>' + (sesion && sesion.ticket ? "Ver ticket" : "No disponible") + '</button></td></tr>';
    var ultimaEtapa = rows.slice().reverse().find(function (r) {
        return r[4] !== "Pendiente";
    });
    var estadoActual = ultimaEtapa ? ultimaEtapa[4] : "Pendiente";
    $("cur").textContent = estadoActual;
    $("cur").className = "chip c-" + estadoActual;
    $("currentStage").textContent = ultimaEtapa
        ? ultimaEtapa[0] + " · " + ultimaEtapa[1]
        : "Sin etapas completadas";

    document.querySelectorAll("[data-action='ticket']").forEach(function (button) {
        button.onclick = function () {
            abrirDocumento("ticket");
        };
    });

    document.querySelectorAll("[data-action='receipt']").forEach(function (button) {
        button.onclick = function () {
            if (!sesion || !sesion.payRef) {
                toast("No se encontró un pago para descargar.");
                return;
            }
            abrirDocumento("comprobante");
        };
    });

    var t = new Date();

    $("up").textContent =
        "Actualizado " +
        t.toLocaleTimeString("es-PE", {
            hour: "2-digit",
            minute: "2-digit"
        });
}

setInterval(function () {
    if ($("app").classList.contains("hidden")) return;

    api("/api/me")
        .then(function (d) {

            var y = window.scrollY;
            enter(adaptar(d));
            window.scrollTo(0, y);
        })
        .catch(function (err) {
            if (err.status === 401) {
                $("out").onclick();
                toast("Tu sesión expiró. Inicia sesión nuevamente.");
            }
        });
}, 30000);

api("/api/me")
    .then(function (d) {
        enter(adaptar(d));
    })
    .catch(function () { });


function gen() {
    var n = sinTildes((regData.nombres || $("rn").value).toLowerCase().trim()),
        a = sinTildes((regData.apellidos || $("ra").value).toLowerCase().trim()),
        d = $("rd").value.trim();

    $("ge").textContent =
        n && a && d.length >= 4
            ? (
                n[0] +
                a.split(" ")[0] +
                d.slice(-4) +
                "@alumnos.unp.edu.pe"
            ).replace(/\s/g, "")
            : "---@alumnos.unp.edu.pe";
}

function chk(el, m, ok, msg) {
    el.classList.toggle("err", !ok);
    el.classList.toggle("ok", ok && el.value !== "");

    $(m).textContent = ok ? "" : msg;

    return ok;
}

function vD() {
    var v = $("rd").value = $("rd").value.replace(/\D/g, "");

    return chk(
        $("rd"),
        "rde",
        v.length === 8,
        "El DNI debe tener exactamente 8 dígitos."
    );
}

function vT() {
    var v = $("rt").value = $("rt").value.replace(/\D/g, "");

    return chk(
        $("rt"),
        "rte",
        v === "" || /^9\d{8}$/.test(v),
        "El teléfono debe tener 9 dígitos y empezar con 9."
    );
}

function vP() {
    var password = $("rp").value;
    var bytes = new TextEncoder().encode(password).length;

    return chk(
        $("rp"),
        "rpe",
        password.length >= 8 && bytes <= 72,
        "La contraseña debe tener al menos 8 caracteres y no superar 72 bytes."
    );
}

function vEmail() {
    var v = $("rem").value.trim();
    return chk(
        $("rem"),
        "reme",
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 120,
        "Ingresa un correo válido de hasta 120 caracteres."
    );
}

function vImagen(i, m, etiqueta) {
    var input = $(i);
    var archivo = input.files[0];
    var tipos = ["image/jpeg", "image/png", "image/webp"];
    var error = !archivo
        ? etiqueta + " es obligatoria."
        : archivo.size < 12
            ? etiqueta + " no es una imagen válida."
            : archivo.size > 5 * 1024 * 1024
                ? etiqueta + " no debe superar 5 MB."
                : archivo.type && tipos.indexOf(archivo.type) === -1
                    ? etiqueta + " debe ser JPG, PNG o WEBP."
                    : "";

    input.classList.toggle("err", !!error);
    input.classList.toggle("ok", !!archivo && !error);
    $(m).textContent = error || etiqueta + " cargada.";
    $(m).style.color = error ? "#e5484d" : "var(--ok)";
    return !error;
}

var consultaActual = 0;
var identidadManual = false;
var permisoIdentidadManual = null;
function consultarDni() {
    var turno = ++consultaActual;
    regData = {};
    identidadManual = false;
    permisoIdentidadManual = null;
    $("rn").value = $("ra").value = "";
    $("rn").readOnly = $("ra").readOnly = true;
    $("reintentarDni").classList.add("hidden");
    $("consultaManualElDni").classList.add("hidden");
    $("identidadManualAyuda").classList.add("hidden");
    if (!vD()) return;
    var dni = $("rd").value;
    $("rde").textContent = "Consultando ElDNI…";
    api("/api/registro/dni", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dni: dni })
    }).then(function (datos) {
        if (turno !== consultaActual || $("rd").value !== dni) return;
        regData = datos;
        $("rn").value = datos.nombres;
        $("ra").value = datos.apellidos;
        $("rn").readOnly = $("ra").readOnly = true;
        $("rde").textContent = "Identidad encontrada.";
        gen();
    }).catch(function (error) {
        if (turno !== consultaActual) return;
        $("reintentarDni").classList.remove("hidden");
        if (error.status === 503 && error.permisoManual) {
            identidadManual = true;
            permisoIdentidadManual = error.permisoManual;
            $("rn").readOnly = $("ra").readOnly = false;
            $("consultaManualElDni").classList.remove("hidden");
            $("identidadManualAyuda").classList.remove("hidden");
            $("rde").textContent = "No se pudo consultar ElDNI desde el servidor. Puedes abrir ElDNI y copiar los datos para continuar.";
        } else {
            $("rde").textContent = error.message;
        }
    });
}
$("rd").oninput = consultarDni;
$("reintentarDni").onclick = consultarDni;

$("rem").oninput = function () {
    if ($("rem").value) vEmail();
};

$("rf1").addEventListener("submit", function (e) {
    e.preventDefault();

    if (!vEmail()) return;
    if (!regData.comprobante || regData.dni !== $("rd").value) {
        if (!identidadManual || !$("rn").value.trim() || !$("ra").value.trim()) {
            $("rde").textContent = "Consulta un DNI válido antes de continuar.";
            return;
        }
        var botonManual = $("rf1").querySelector("button[type=submit]");
        botonManual.disabled = true;
        $("rde").textContent = "Validando los datos de identidad…";
        api("/api/registro/identidad-manual", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                dni: $("rd").value,
                permisoManual: permisoIdentidadManual,
                nombres: $("rn").value,
                apellidos: $("ra").value
            })
        }).then(function (datos) {
            regData = datos;
            gen();
            botonManual.disabled = false;
            $("rf1").requestSubmit();
        }).catch(function (error) {
            $("rde").textContent = error.message;
            botonManual.disabled = false;
        });
        return;
    }

    var btn = $("rf1").querySelector("button[type=submit]");
    btn.disabled = $("rd").disabled = $("rem").disabled = true;

    api("/api/registro/basico", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            dni: regData.dni,
            comprobante: regData.comprobante,
            emailPersonal: $("rem").value.trim().toLowerCase()
        })
    })
        .then(function (d) {
            if (d.pagado) {
                toast("Ya registramos tu pago. Completa tu verificación.");
                wizardStep(3);
            } else {
                wizardStep(2);
            }
        })
        .catch(function (err) {
            toast(err.message);

            if (err.status === 400) $("reintentarDni").classList.remove("hidden");
            if (err.status === 403) $("rde").textContent = err.message;
            if (err.status === 409) {
                lt(1);
            }
        })
        .then(function () {
            btn.disabled = $("rd").disabled = $("rem").disabled = false;
        });
});

$("payBtn").onclick = function () {
    $("payBtn").disabled = true;
    $("payBtn").textContent = "Registrando...";
    setTimeout(function () {
        document.querySelector(".pay-container").classList.add("hidden");
        $("payProgress").classList.remove("hidden");
        runPaymentProgress();
    }, 300);
};
function reiniciarPago() {
    document.querySelector(".pay-container").classList.remove("hidden");
    $("payProgress").classList.add("hidden");

    $("payBtn").disabled = false;
    $("payBtn").textContent = "Simular pago S/ 400.00";

    $("pbar").style.width = "0%";
    $("pstatus").textContent = "Iniciando...";
    $("pstatus").style.color = "";

    ["ps1", "ps2", "ps3", "ps4"].forEach(function (id) {
        $(id).querySelector("td:last-child").innerHTML = '<span class="chip c-Pendiente">Pendiente</span>';
    });
}

function runPaymentProgress() {
    var stages = [
        { id: "ps1", label: "Inicio de simulación", pct: 25 },
        { id: "ps2", label: "Registro del pago", pct: 50 },
        { id: "ps3", label: "Confirmación del estado", pct: 75 },
        { id: "ps4", label: "Preparación del comprobante", pct: 100 }
    ];

    var current = 0;

    function nextStage() {
        if (current >= stages.length) {
            $("pstatus").textContent = "Registrando el pago...";

            api("/api/registro/pago", { method: "POST" })
                .then(function () {
                    $("pstatus").textContent = "Pago simulado registrado correctamente";
                    $("pstatus").style.color = "var(--ok)";


                    setTimeout(function () {
                        wizardStep(3);
                    }, 1200);
                })
                .catch(function (err) {
                    toast(err.message);
                    reiniciarPago();

                    if (err.status === 401) wizardStep(1);
                });

            return;
        }

        var stage = stages[current];

        $("pbar").style.width = stage.pct + "%";
        $("pstatus").textContent = stage.label + "...";

        var row = $(stage.id);
        row.querySelector("td:last-child").innerHTML = '<span class="chip c-Procesando">Procesando</span>';

        setTimeout(function () {
            row.querySelector("td:last-child").innerHTML = '<span class="chip c-Confirmado">Confirmado</span>';
            current++;
            setTimeout(nextStage, 400);
        }, 800 + Math.random() * 600);
    }

    nextStage();
}


$("rt").oninput = vT;

$("rp").oninput = function () {
    if ($("rp").value) vP();
};

["rph", "rdni_front", "rdni_back"].forEach(function (id) {
    $(id).onchange = function () {
        var messages = { rph: "La foto", rdni_front: "La foto frontal del DNI", rdni_back: "La foto del reverso del DNI" };
        var messageIds = { rph: "rphe", rdni_front: "rdni_fronte", rdni_back: "rdni_backe" };
        vImagen(id, messageIds[id], messages[id]);
    };
});

$("rf3").addEventListener("submit", function (e) {
    e.preventDefault();

    var es = vEscuela(),
        t = vT(),
        d = vP(),
        f = vImagen("rph", "rphe", "La foto"),
        df = vImagen("rdni_front", "rdni_fronte", "La foto frontal del DNI"),
        db = vImagen("rdni_back", "rdni_backe", "La foto del reverso del DNI");

    if (!(es && t && d && f && df && db)) return;

    gen();

    var em = $("ge").textContent;

    var fd = new FormData();
    fd.append("telefono", $("rt").value);
    fd.append("password", $("rp").value);
    fd.append("escuela", $("res").value);
    fd.append("foto", $("rph").files[0]);
    fd.append("dni_frente", $("rdni_front").files[0]);
    fd.append("dni_reverso", $("rdni_back").files[0]);

    var btn = $("rf3").querySelector("button[type=submit]");
    btn.disabled = true;

    api("/api/registro/completar", { method: "POST", body: fd })
        .then(function (d) {
            var s = adaptar(d);

            $("rf1").reset();
            $("rf3").reset();

            ["rd", "rn", "ra", "rt", "rp", "rem"].forEach(function (i) {
                $(i).classList.remove("ok", "err");
            });

            regData = {};
            $("rde").textContent = "";
            ++consultaActual;
            gen();
            reiniciarPago();

            enter(s);

            toast(
                "Registro exitoso. Tu correo institucional: " +
                s.email +
                ". Descarga tu ficha con el botón de documento."
            );
        })
        .catch(function (err) {
            toast(err.message);

            if (err.status === 409) {
                $("em").value = em;
                lt(1);
            } else if (err.status === 403) {
                wizardStep(2);
            } else if (err.status === 401 || err.status === 428) {
                wizardStep(1);
            }
        })
        .then(function () {
            btn.disabled = false;
        });
});

function abrirDocumento(tipo) {
    var ventana = window.open("imprimir.html?doc=" + encodeURIComponent(tipo), "_blank", "noopener");
    if (!ventana) location.href = "imprimir.html?doc=" + encodeURIComponent(tipo);
}

$("pdfBtn").onclick = function () {
    if (!sesion) {
        toast("Inicia sesión para descargar tu ficha.");
        return;
    }
    abrirDocumento("ficha");
};

var catalogo = null;

function cargarCatalogo() {
    api("/api/catalogos")
        .then(function (c) {
            catalogo = c;
            var sel = $("res");
            sel.textContent = "";
            var vacia = document.createElement("option");
            vacia.value = "";
            vacia.textContent = "Elige tu escuela profesional";
            sel.appendChild(vacia);
            c.areas.forEach(function (area) {
                var grupo = document.createElement("optgroup");
                grupo.label = "Área " + area.codigo + " · " + area.nombre;
                area.escuelas.forEach(function (e) {
                    var op = document.createElement("option");
                    op.value = e.id;
                    op.textContent = e.nombre + " (" + e.vacantes + " vacantes)";
                    grupo.appendChild(op);
                });
                sel.appendChild(grupo);
            });
        })
        .catch(function () {
            $("res").innerHTML = '<option value="">No se pudo cargar la lista. Recarga la página.</option>';
        });
}

function areaDeEscuela(id) {
    if (!catalogo) return null;
    for (var i = 0; i < catalogo.areas.length; i++) {
        var area = catalogo.areas[i];
        for (var j = 0; j < area.escuelas.length; j++) {
            if (String(area.escuelas[j].id) === String(id)) return { area: area, escuela: area.escuelas[j] };
        }
    }
    return null;
}

function vEscuela() {
    var v = $("res").value;
    var ok = !!v;
    $("res").classList.toggle("err", !ok);
    $("res").classList.toggle("ok", ok);
    $("rese").textContent = ok ? "" : "Elige la escuela profesional a la que postulas.";
    return ok;
}

$("res").onchange = function () {
    vEscuela();
    var info = areaDeEscuela($("res").value);
    var caja = $("turnoInfo");
    if (!info) {
        caja.classList.add("hidden");
        return;
    }
    caja.textContent = info.escuela.facultad + " · Área " + info.area.codigo + " · " + info.area.turno.nombre +
        ": " + fecha(info.area.turno.fecha) + ", inicio " + info.area.turno.horaInicio + " h.";
    caja.classList.remove("hidden");
};

cargarCatalogo();

var TEXTO_DOCUMENTOS = {
    Pendiente: "La Oficina Central de Admisión revisará tu foto y tu DNI. Tu ticket se emite cuando los apruebe.",
    Aprobado: "Tus documentos fueron aprobados.",
    Observado: "Admisión observó tus documentos. Corrige lo indicado y vuelve a enviarlos."
};

function renderDocumentos(s) {
    var estado = s.estadoDocumentos;
    $("docsEstado").textContent = estado;
    $("docsEstado").className = "chip c-" + estado;
    $("docsTexto").textContent = TEXTO_DOCUMENTOS[estado] +
        (estado === "Observado" && s.observacionDocumentos ? " Observación: " + s.observacionDocumentos : "");
    if (estado !== "Aprobado") {
        $("docsTexto").textContent += " Reenvíos utilizados: " + Math.min(s.reenvios, 3) + " de 3.";
        if (s.reenvios >= 3) $("docsTexto").textContent = "Último envío recibido. Admisión resolverá tu expediente.";
    }
    $("docsForm").classList.toggle("hidden", estado !== "Observado" || s.reenvios >= 3);
}

$("docsForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var fd = new FormData();
    var campos = { dFoto: "foto", dFrente: "dni_frente", dReverso: "dni_reverso" };
    var hay = false;
    Object.keys(campos).forEach(function (id) {
        var archivo = $(id).files[0];
        if (archivo) {
            fd.append(campos[id], archivo);
            hay = true;
        }
    });
    if (!hay) {
        $("docsError").textContent = "Adjunta al menos una imagen corregida.";
        return;
    }
    $("docsError").textContent = "";
    var boton = $("docsForm").querySelector("button");
    boton.disabled = true;
    api("/api/me/documentos", { method: "PUT", body: fd })
        .then(function (d) {
            $("docsForm").reset();
            enter(adaptar(d));
            toast("Documentos enviados. Admisión los revisará de nuevo.");
        })
        .catch(function (err) {
            $("docsError").textContent = err.message;
        })
        .then(function () {
            boton.disabled = false;
        });
});

function renderTicket(s) {
    var t = s.ticket;
    $("ticketCard").classList.toggle("hidden", !t);
    if (!t) return;
    var datos = [
        ["Código", t.codigo],
        ["Fecha", fecha(t.fechaExamen) + " · " + t.horaInicio + " h"],
        ["Pabellón", t.pabellon],
        ["Aula y asiento", t.aula + " · asiento " + t.asiento],
        ["Ingreso", t.puerta],
        ["Puertas", t.horaApertura + " a " + t.horaCierre + " h"]
    ];
    $("ticketDatos").innerHTML = datos.map(function (x) {
        return '<div class="kv"><b>' + esc(x[0]) + "</b><span>" + esc(x[1]) + "</span></div>";
    }).join("");
}

$("verTicket").onclick = function () {
    abrirDocumento("ticket");
};
