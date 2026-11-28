/*
 * Codificador de códigos QR (ISO/IEC 18004) en modo byte, nivel de corrección M,
 * versiones 1 a 10. Devuelve la matriz de módulos o un SVG listo para insertar.
 */
(function (raiz, fabrica) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.QR = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // [total de codewords, codewords de corrección por bloque, [bloques, datos por bloque]...]
  var BLOQUES_M = [
    null,
    [26, 10, [1, 16]],
    [44, 16, [1, 28]],
    [70, 26, [1, 44]],
    [100, 18, [2, 32]],
    [134, 24, [2, 43]],
    [172, 16, [4, 27]],
    [196, 18, [4, 31]],
    [242, 22, [2, 38], [2, 39]],
    [292, 22, [3, 36], [2, 37]],
    [346, 26, [4, 43], [1, 44]]
  ];
  var ALINEACION = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  var INFO_VERSION = [null, 0, 0, 0, 0, 0, 0, 0x07c94, 0x085bc, 0x09a99, 0x0a4d3];

  // ---------- Campo de Galois GF(256) ----------
  var EXP = new Array(512);
  var LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function multiplicar(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function polinomioGenerador(grado) {
    var poli = [1];
    for (var i = 0; i < grado; i++) {
      var siguiente = new Array(poli.length + 1).fill(0);
      for (var j = 0; j < poli.length; j++) {
        siguiente[j] ^= poli[j];
        siguiente[j + 1] ^= multiplicar(poli[j], EXP[i]);
      }
      poli = siguiente;
    }
    return poli;
  }

  function correccion(datos, grado) {
    var generador = polinomioGenerador(grado);
    var resto = datos.concat(new Array(grado).fill(0));
    for (var i = 0; i < datos.length; i++) {
      var factor = resto[i];
      if (factor === 0) continue;
      for (var j = 0; j < generador.length; j++) resto[i + j] ^= multiplicar(generador[j], factor);
    }
    return resto.slice(datos.length);
  }

  // ---------- Datos ----------
  function utf8(texto) {
    var bytes = [];
    var codificado = unescape(encodeURIComponent(texto));
    for (var i = 0; i < codificado.length; i++) bytes.push(codificado.charCodeAt(i));
    return bytes;
  }

  function capacidad(version) {
    var b = BLOQUES_M[version];
    var total = 0;
    for (var i = 2; i < b.length; i++) total += b[i][0] * b[i][1];
    return total;
  }

  function elegirVersion(longitud) {
    for (var v = 1; v <= 10; v++) {
      var bits = 4 + (v < 10 ? 8 : 16) + longitud * 8;
      if (bits <= capacidad(v) * 8) return v;
    }
    throw new Error("El texto es demasiado largo para el código QR.");
  }

  function codewordsDeDatos(bytes, version) {
    var bits = [];
    function agregar(valor, cantidad) {
      for (var i = cantidad - 1; i >= 0; i--) bits.push((valor >>> i) & 1);
    }
    var total = capacidad(version) * 8;
    agregar(4, 4);
    agregar(bytes.length, version < 10 ? 8 : 16);
    bytes.forEach(function (b) { agregar(b, 8); });
    agregar(0, Math.min(4, total - bits.length));
    while (bits.length % 8) bits.push(0);
    var codewords = [];
    for (var i = 0; i < bits.length; i += 8) {
      var valor = 0;
      for (var j = 0; j < 8; j++) valor = (valor << 1) | bits[i + j];
      codewords.push(valor);
    }
    for (var relleno = 0xec; codewords.length < total / 8; relleno ^= 0xec ^ 0x11) codewords.push(relleno);
    return codewords;
  }

  function intercalar(datos, version) {
    var b = BLOQUES_M[version];
    var bloques = [];
    var posicion = 0;
    for (var g = 2; g < b.length; g++) {
      for (var n = 0; n < b[g][0]; n++) {
        var parte = datos.slice(posicion, posicion + b[g][1]);
        posicion += b[g][1];
        bloques.push({ datos: parte, ec: correccion(parte, b[1]) });
      }
    }
    var salida = [];
    var maximo = Math.max.apply(null, bloques.map(function (x) { return x.datos.length; }));
    for (var i = 0; i < maximo; i++) {
      bloques.forEach(function (x) { if (i < x.datos.length) salida.push(x.datos[i]); });
    }
    for (var k = 0; k < b[1]; k++) {
      bloques.forEach(function (x) { salida.push(x.ec[k]); });
    }
    return salida;
  }

  // ---------- Matriz ----------
  function crearMatriz(version) {
    var tamano = version * 4 + 17;
    var modulos = [];
    var reservado = [];
    for (var i = 0; i < tamano; i++) {
      modulos.push(new Array(tamano).fill(false));
      reservado.push(new Array(tamano).fill(false));
    }
    return { tamano: tamano, modulos: modulos, reservado: reservado };
  }

  function fijar(m, x, y, oscuro) {
    m.modulos[y][x] = oscuro;
    m.reservado[y][x] = true;
  }

  function patronesFijos(m, version) {
    var t = m.tamano;
    function buscador(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var x = cx + dx;
          var y = cy + dy;
          if (x < 0 || y < 0 || x >= t || y >= t) continue;
          var d = Math.max(Math.abs(dx), Math.abs(dy));
          fijar(m, x, y, d !== 2 && d !== 4);
        }
      }
    }
    buscador(3, 3);
    buscador(t - 4, 3);
    buscador(3, t - 4);
    for (var i = 0; i < t; i++) {
      if (!m.reservado[6][i]) fijar(m, i, 6, i % 2 === 0);
      if (!m.reservado[i][6]) fijar(m, 6, i, i % 2 === 0);
    }
    var pos = ALINEACION[version];
    for (var a = 0; a < pos.length; a++) {
      for (var b = 0; b < pos.length; b++) {
        if ((a === 0 && b === 0) || (a === 0 && b === pos.length - 1) || (a === pos.length - 1 && b === 0)) continue;
        for (var dy2 = -2; dy2 <= 2; dy2++) {
          for (var dx2 = -2; dx2 <= 2; dx2++) {
            fijar(m, pos[a] + dx2, pos[b] + dy2, Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
          }
        }
      }
    }
    // Reserva de la información de formato y módulo oscuro
    for (var k = 0; k < 9; k++) {
      m.reservado[8][k] = true;
      m.reservado[k][8] = true;
    }
    for (var k2 = 0; k2 < 8; k2++) {
      m.reservado[8][t - 1 - k2] = true;
      m.reservado[t - 1 - k2][8] = true;
    }
    fijar(m, 8, t - 8, true);
    if (version >= 7) {
      var info = INFO_VERSION[version];
      for (var bit = 0; bit < 18; bit++) {
        var oscuro = ((info >>> bit) & 1) === 1;
        var fila = Math.floor(bit / 3);
        var col = t - 11 + (bit % 3);
        fijar(m, col, fila, oscuro);
        fijar(m, fila, col, oscuro);
      }
    }
  }

  function colocarDatos(m, codewords) {
    var t = m.tamano;
    var bit = 0;
    var total = codewords.length * 8;
    for (var derecha = t - 1; derecha >= 1; derecha -= 2) {
      if (derecha === 6) derecha = 5;
      for (var vertical = 0; vertical < t; vertical++) {
        for (var j = 0; j < 2; j++) {
          var x = derecha - j;
          var haciaArriba = ((derecha + 1) & 2) === 0;
          var y = haciaArriba ? t - 1 - vertical : vertical;
          if (m.reservado[y][x]) continue;
          if (bit < total) m.modulos[y][x] = ((codewords[bit >>> 3] >>> (7 - (bit & 7))) & 1) === 1;
          bit++;
        }
      }
    }
  }

  var MASCARAS = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return ((x * y) % 2) + ((x * y) % 3) === 0; },
    function (x, y) { return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; },
    function (x, y) { return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; }
  ];

  function aplicarMascara(m, numero) {
    var f = MASCARAS[numero];
    for (var y = 0; y < m.tamano; y++) {
      for (var x = 0; x < m.tamano; x++) {
        if (!m.reservado[y][x] && f(x, y)) m.modulos[y][x] = !m.modulos[y][x];
      }
    }
  }

  function informacionFormato(m, mascara) {
    var datos = (0 << 3) | mascara; // nivel M = 00
    var resto = datos;
    for (var i = 0; i < 10; i++) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
    var bits = ((datos << 10) | resto) ^ 0x5412;
    var t = m.tamano;
    function bitN(n) { return ((bits >>> n) & 1) === 1; }
    for (var a = 0; a <= 5; a++) m.modulos[a][8] = bitN(a);
    m.modulos[7][8] = bitN(6);
    m.modulos[8][8] = bitN(7);
    m.modulos[8][7] = bitN(8);
    for (var b = 9; b < 15; b++) m.modulos[8][14 - b] = bitN(b);
    for (var c = 0; c < 8; c++) m.modulos[8][t - 1 - c] = bitN(c);
    for (var d = 8; d < 15; d++) m.modulos[t - 15 + d][8] = bitN(d);
    m.modulos[t - 8][8] = true;
  }

  function penalizacion(m) {
    var t = m.tamano;
    var mod = m.modulos;
    var puntos = 0;
    function corridas(obtener) {
      for (var i = 0; i < t; i++) {
        var largo = 1;
        for (var j = 1; j < t; j++) {
          if (obtener(i, j) === obtener(i, j - 1)) {
            largo++;
            if (largo === 5) puntos += 3;
            else if (largo > 5) puntos += 1;
          } else largo = 1;
        }
      }
    }
    corridas(function (i, j) { return mod[i][j]; });
    corridas(function (i, j) { return mod[j][i]; });
    for (var y = 0; y < t - 1; y++) {
      for (var x = 0; x < t - 1; x++) {
        var c = mod[y][x];
        if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) puntos += 3;
      }
    }
    var patron = [true, false, true, true, true, false, true, false, false, false, false];
    var invertido = patron.slice().reverse();
    function coincide(obtener, i, j, p) {
      for (var k = 0; k < 11; k++) if (obtener(i, j + k) !== p[k]) return false;
      return true;
    }
    for (var i2 = 0; i2 < t; i2++) {
      for (var j2 = 0; j2 <= t - 11; j2++) {
        var horiz = function (a, b) { return mod[a][b]; };
        var vert = function (a, b) { return mod[b][a]; };
        if (coincide(horiz, i2, j2, patron) || coincide(horiz, i2, j2, invertido)) puntos += 40;
        if (coincide(vert, i2, j2, patron) || coincide(vert, i2, j2, invertido)) puntos += 40;
      }
    }
    var oscuros = 0;
    for (var y2 = 0; y2 < t; y2++) for (var x2 = 0; x2 < t; x2++) if (mod[y2][x2]) oscuros++;
    puntos += Math.floor(Math.abs(oscuros * 20 - t * t * 10) / (t * t)) * 10;
    return puntos;
  }

  function generar(texto) {
    var bytes = utf8(String(texto));
    var version = elegirVersion(bytes.length);
    var codewords = intercalar(codewordsDeDatos(bytes, version), version);
    var mejor = null;
    for (var mascara = 0; mascara < 8; mascara++) {
      var m = crearMatriz(version);
      patronesFijos(m, version);
      colocarDatos(m, codewords);
      aplicarMascara(m, mascara);
      informacionFormato(m, mascara);
      var puntos = penalizacion(m);
      if (!mejor || puntos < mejor.puntos) mejor = { puntos: puntos, matriz: m.modulos, version: version, mascara: mascara };
    }
    return mejor;
  }

  function svg(texto, opciones) {
    var o = opciones || {};
    var margen = o.margen == null ? 4 : o.margen;
    var qr = generar(texto);
    var t = qr.matriz.length;
    var lado = t + margen * 2;
    var trazos = [];
    for (var y = 0; y < t; y++) {
      for (var x = 0; x < t; x++) {
        if (qr.matriz[y][x]) trazos.push("M" + (x + margen) + "," + (y + margen) + "h1v1h-1z");
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + lado + " " + lado +
      '" shape-rendering="crispEdges" role="img" aria-label="' + (o.etiqueta || "Código QR") + '">' +
      '<rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="' + trazos.join("") + '"/></svg>';
  }

  return { generar: generar, svg: svg };
});
