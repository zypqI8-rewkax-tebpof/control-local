import { db } from '../db/database';
import { descargarBlob } from './formatters';

const BACKUP_FORMAT_VERSION = 1;
const BACKUP_APP_ID = 'control-local';

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('No se pudo leer el archivo adjunto.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl, fallbackType = 'application/octet-stream') {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1) return null;

  const meta = dataUrl.slice(0, commaIndex);
  const base64 = dataUrl.slice(commaIndex + 1);
  const mimeMatch = meta.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : fallbackType;

  try {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return null;
  }
}

function formatTimestampForFile(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}_${hh}${mm}`;
}

export async function obtenerEstadisticasAlmacenamiento() {
  const [inventarios, itemsCount, comprobantes] = await Promise.all([
    db.inventarios.toArray(),
    db.inventarioItems.count(),
    db.comprobantes.toArray(),
  ]);

  let adjuntosCount = 0;
  let adjuntosBytes = 0;

  inventarios.forEach((inv) => {
    if (inv.respaldoBlob instanceof Blob) {
      adjuntosCount += 1;
      adjuntosBytes += inv.respaldoBlob.size || inv.respaldoTamano || 0;
    }
  });

  comprobantes.forEach((comp) => {
    if (comp.adjuntoBlob instanceof Blob) {
      adjuntosCount += 1;
      adjuntosBytes += comp.adjuntoBlob.size || comp.adjuntoTamano || 0;
    }
  });

  let cuota = null;
  let persistente = null;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        cuota = {
          usage: est.usage ?? 0,
          quota: est.quota ?? 0,
        };
      }
      if (navigator.storage.persisted) {
        persistente = await navigator.storage.persisted();
      }
    } catch {
      // Navegador restringido o sin soporte
    }
  }

  return {
    inventarios: inventarios.length,
    inventarioItems: itemsCount,
    comprobantes: comprobantes.length,
    adjuntosCount,
    adjuntosBytes,
    cuota,
    persistente,
  };
}

export async function solicitarAlmacenamientoPersistente() {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, granted: false };
  }
  try {
    const granted = await navigator.storage.persist();
    return { supported: true, granted };
  } catch {
    return { supported: true, granted: false };
  }
}

export async function construirRespaldoJSON({ incluirAdjuntos = true } = {}) {
  const [inventariosRaw, itemsRaw, comprobantesRaw] = await Promise.all([
    db.inventarios.toArray(),
    db.inventarioItems.toArray(),
    db.comprobantes.toArray(),
  ]);

  let totalAdjuntosIncluidos = 0;

  const inventarios = await Promise.all(
    inventariosRaw.map(async (inv) => {
      const rest = { ...inv };
      const blob = rest.respaldoBlob;
      delete rest.respaldoBlob;

      if (incluirAdjuntos && blob instanceof Blob) {
        const respaldoBase64 = await blobToDataUrl(blob);
        totalAdjuntosIncluidos += 1;
        return {
          ...rest,
          respaldoNombre: rest.respaldoNombre || 'respaldo',
          respaldoTipo: rest.respaldoTipo || blob.type || 'application/octet-stream',
          respaldoTamano: rest.respaldoTamano || blob.size || 0,
          respaldoBase64,
        };
      }

      return {
        ...rest,
        respaldoNombre: '',
        respaldoTipo: '',
        respaldoTamano: 0,
        respaldoBase64: null,
      };
    })
  );

  const comprobantes = await Promise.all(
    comprobantesRaw.map(async (comp) => {
      const rest = { ...comp };
      const blob = rest.adjuntoBlob;
      delete rest.adjuntoBlob;

      if (incluirAdjuntos && blob instanceof Blob) {
        const adjuntoBase64 = await blobToDataUrl(blob);
        totalAdjuntosIncluidos += 1;
        return {
          ...rest,
          adjuntoNombre: rest.adjuntoNombre || 'comprobante',
          adjuntoTipo: rest.adjuntoTipo || blob.type || 'application/octet-stream',
          adjuntoTamano: rest.adjuntoTamano || blob.size || 0,
          adjuntoBase64,
        };
      }

      return {
        ...rest,
        adjuntoNombre: '',
        adjuntoTipo: '',
        adjuntoTamano: 0,
        adjuntoBase64: null,
      };
    })
  );

  return {
    app: BACKUP_APP_ID,
    version: BACKUP_FORMAT_VERSION,
    exportadoEn: new Date().toISOString(),
    incluyeAdjuntos: Boolean(incluirAdjuntos),
    resumen: {
      inventarios: inventarios.length,
      inventarioItems: itemsRaw.length,
      comprobantes: comprobantes.length,
      adjuntosIncluidos: totalAdjuntosIncluidos,
    },
    data: {
      inventarios,
      inventarioItems: itemsRaw,
      comprobantes,
    },
  };
}

export async function descargarRespaldoJSON({ incluirAdjuntos = true } = {}) {
  const payload = await construirRespaldoJSON({ incluirAdjuntos });
  const jsonText = JSON.stringify(payload);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const suffix = incluirAdjuntos ? '' : '-sin-adjuntos';
  const filename = `control-local-respaldo-${formatTimestampForFile()}${suffix}.json`;
  descargarBlob(blob, filename);
  return {
    filename,
    bytes: blob.size,
    resumen: payload.resumen,
  };
}

export async function leerYValidarRespaldoJSON(file) {
  if (!file) {
    return { ok: false, error: 'No se seleccionó ningún archivo.' };
  }

  let parsed;
  try {
    const text = await file.text();
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: 'El archivo no tiene un formato JSON válido.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Estructura de respaldo inválida.' };
  }

  const data = parsed.data || parsed;
  if (
    !Array.isArray(data.inventarios) ||
    !Array.isArray(data.inventarioItems) ||
    !Array.isArray(data.comprobantes)
  ) {
    return {
      ok: false,
      error:
        'El archivo JSON no contiene las colecciones esperadas (inventarios, inventarioItems, comprobantes).',
    };
  }

  const adjuntosEnArchivo =
    data.inventarios.filter((inv) => Boolean(inv?.respaldoBase64)).length +
    data.comprobantes.filter((comp) => Boolean(comp?.adjuntoBase64)).length;

  return {
    ok: true,
    filename: file.name,
    bytes: file.size,
    payload: {
      app: parsed.app || BACKUP_APP_ID,
      version: parsed.version || 1,
      exportadoEn: parsed.exportadoEn || null,
      incluyeAdjuntos: Boolean(parsed.incluyeAdjuntos || adjuntosEnArchivo > 0),
      data: {
        inventarios: data.inventarios,
        inventarioItems: data.inventarioItems,
        comprobantes: data.comprobantes,
      },
    },
    preview: {
      exportadoEn: parsed.exportadoEn || null,
      version: parsed.version || 1,
      inventarios: data.inventarios.length,
      inventarioItems: data.inventarioItems.length,
      comprobantes: data.comprobantes.length,
      adjuntos: adjuntosEnArchivo,
      appValida: !parsed.app || parsed.app === BACKUP_APP_ID,
    },
  };
}

export async function restaurarRespaldoJSON(payload, { modo = 'combinar' } = {}) {
  const rawInv = Array.isArray(payload?.data?.inventarios)
    ? payload.data.inventarios
    : [];
  const rawItems = Array.isArray(payload?.data?.inventarioItems)
    ? payload.data.inventarioItems
    : [];
  const rawComp = Array.isArray(payload?.data?.comprobantes)
    ? payload.data.comprobantes
    : [];

  // Convertimos los Base64 a Blob ANTES de abrir la transacción IndexedDB
  const preparedInv = rawInv.map((inv) => {
    const oldId = inv.id;
    const rest = { ...inv };
    const base64 = rest.respaldoBase64;
    delete rest.id;
    delete rest.respaldoBase64;
    delete rest.respaldoBlob;

    const blob = base64
      ? dataUrlToBlob(base64, rest.respaldoTipo || 'application/octet-stream')
      : null;

    return {
      oldId,
      record: {
        ...rest,
        respaldoBlob: blob,
        respaldoNombre: blob ? rest.respaldoNombre || 'respaldo' : '',
        respaldoTipo: blob ? rest.respaldoTipo || blob.type : '',
        respaldoTamano: blob ? rest.respaldoTamano || blob.size : 0,
      },
    };
  });

  const preparedItems = rawItems.map((it) => {
    const oldInvId = it.inventarioId;
    const rest = { ...it };
    delete rest.id;
    return { oldInvId, record: rest };
  });

  const preparedComp = rawComp.map((comp) => {
    const oldInvId = comp.inventarioId;
    const rest = { ...comp };
    const base64 = rest.adjuntoBase64;
    delete rest.id;
    delete rest.adjuntoBase64;
    delete rest.adjuntoBlob;

    const blob = base64
      ? dataUrlToBlob(base64, rest.adjuntoTipo || 'application/octet-stream')
      : null;

    return {
      oldInvId,
      record: {
        ...rest,
        adjuntoBlob: blob,
        adjuntoNombre: blob ? rest.adjuntoNombre || 'comprobante' : '',
        adjuntoTipo: blob ? rest.adjuntoTipo || blob.type : '',
        adjuntoTamano: blob ? rest.adjuntoTamano || blob.size : 0,
      },
    };
  });

  const idMap = new Map();

  await db.transaction(
    'rw',
    db.inventarios,
    db.inventarioItems,
    db.comprobantes,
    async () => {
      if (modo === 'reemplazar') {
        await db.inventarioItems.clear();
        await db.comprobantes.clear();
        await db.inventarios.clear();
      }

      for (let i = 0; i < preparedInv.length; i += 1) {
        const entry = preparedInv[i];
        const newId = await db.inventarios.add(entry.record);
        if (entry.oldId !== undefined && entry.oldId !== null) {
          idMap.set(entry.oldId, newId);
        }
      }

      const itemsToAdd = [];
      for (let i = 0; i < preparedItems.length; i += 1) {
        const entry = preparedItems[i];
        const mappedInvId =
          entry.oldInvId !== undefined && entry.oldInvId !== null
            ? idMap.get(entry.oldInvId)
            : null;
        if (mappedInvId) {
          itemsToAdd.push({
            ...entry.record,
            inventarioId: mappedInvId,
          });
        }
      }
      if (itemsToAdd.length > 0) {
        await db.inventarioItems.bulkAdd(itemsToAdd);
      }

      const compToAdd = preparedComp.map((entry) => {
        const mappedInvId =
          entry.oldInvId !== undefined && entry.oldInvId !== null
            ? idMap.get(entry.oldInvId) ?? null
            : null;
        return {
          ...entry.record,
          inventarioId: mappedInvId,
        };
      });
      if (compToAdd.length > 0) {
        await db.comprobantes.bulkAdd(compToAdd);
      }
    }
  );

  return {
    inventarios: preparedInv.length,
    inventarioItems: preparedItems.filter(
      (entry) =>
        entry.oldInvId !== undefined &&
        entry.oldInvId !== null &&
        idMap.has(entry.oldInvId)
    ).length,
    comprobantes: preparedComp.length,
  };
}

export async function vaciarBaseLocal() {
  await db.transaction(
    'rw',
    db.inventarios,
    db.inventarioItems,
    db.comprobantes,
    async () => {
      await db.inventarioItems.clear();
      await db.comprobantes.clear();
      await db.inventarios.clear();
    }
  );
}