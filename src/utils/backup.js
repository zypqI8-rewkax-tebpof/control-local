import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  blobToDataUrl,
  dataUrlToBlob,
  db,
} from '../db/database';
import { descargarBlob } from './formatters';

function formatTimestampForFile(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}_${hh}${mm}`;
}

export async function obtenerEstadisticasAlmacenamiento() {
  const [inventarios, itemsCount, comprobantes, arqueosCount, ultimoRespaldoRow] =
    await Promise.all([
      db.inventarios.toArray(),
      db.inventarioItems.count(),
      db.comprobantes.toArray(),
      db.arqueos.count(),
      db.config.get('ultimoRespaldo'),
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
    arqueos: arqueosCount,
    adjuntosCount,
    adjuntosBytes,
    cuota,
    persistente,
    ultimoRespaldo: ultimoRespaldoRow?.valor || null,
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

export async function construirRespaldoJSON({
  incluirAdjuntos = true,
  actualizarMarcaTiempo = false,
} = {}) {
  const [inventariosRaw, itemsRaw, comprobantesRaw, arqueosRaw, configRaw] =
    await Promise.all([
      db.inventarios.toArray(),
      db.inventarioItems.toArray(),
      db.comprobantes.toArray(),
      db.arqueos.toArray(),
      db.config.toArray(),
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

  const exportadoEn = new Date().toISOString();
  let config = configRaw;

  if (actualizarMarcaTiempo) {
    const registroUltimo = { clave: 'ultimoRespaldo', valor: exportadoEn };
    await db.config.put(registroUltimo);
    config = [
      ...configRaw.filter((entry) => entry?.clave !== 'ultimoRespaldo'),
      registroUltimo,
    ];
  }

  return {
    app: BACKUP_APP_ID,
    version: BACKUP_FORMAT_VERSION,
    exportadoEn,
    incluyeAdjuntos: Boolean(incluirAdjuntos),
    resumen: {
      inventarios: inventarios.length,
      inventarioItems: itemsRaw.length,
      comprobantes: comprobantes.length,
      arqueos: arqueosRaw.length,
      config: config.length,
      adjuntosIncluidos: totalAdjuntosIncluidos,
    },
    data: {
      inventarios,
      inventarioItems: itemsRaw,
      comprobantes,
      arqueos: arqueosRaw,
      config,
    },
  };
}

export async function descargarRespaldoJSON({ incluirAdjuntos = true } = {}) {
  const payload = await construirRespaldoJSON({
    incluirAdjuntos,
    actualizarMarcaTiempo: true,
  });
  const jsonText = JSON.stringify(payload);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const suffix = incluirAdjuntos ? '' : '-sin-adjuntos';
  const filename = `control-local-respaldo-${formatTimestampForFile()}${suffix}.json`;
  descargarBlob(blob, filename);
  return {
    filename,
    bytes: blob.size,
    exportadoEn: payload.exportadoEn,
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

  if (parsed.app && parsed.app !== BACKUP_APP_ID) {
    return {
      ok: false,
      error: 'El archivo no corresponde a un respaldo de Control Local.',
    };
  }

  // Compatible con v1/v2 (`data`), v3 (`datos`) o colecciones en raíz
  const data = parsed.data || parsed.datos || parsed;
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

  const arqueos = Array.isArray(data.arqueos) ? data.arqueos : [];
  const config = Array.isArray(data.config)
    ? data.config.filter((entry) => entry && typeof entry.clave === 'string')
    : [];

  const adjuntosEnArchivo =
    data.inventarios.filter(
      (inv) => typeof inv?.respaldoBase64 === 'string' && inv.respaldoBase64.length > 0
    ).length +
    data.comprobantes.filter(
      (comp) => typeof comp?.adjuntoBase64 === 'string' && comp.adjuntoBase64.length > 0
    ).length;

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
        arqueos,
        config,
      },
    },
    preview: {
      exportadoEn: parsed.exportadoEn || null,
      version: parsed.version || 1,
      inventarios: data.inventarios.length,
      inventarioItems: data.inventarioItems.length,
      comprobantes: data.comprobantes.length,
      arqueos: arqueos.length,
      config: config.length,
      adjuntos: adjuntosEnArchivo,
      appValida: parsed.app === BACKUP_APP_ID,
    },
  };
}

export async function restaurarRespaldoJSON(payload, { modo = 'combinar' } = {}) {
  const source = payload?.data || payload?.datos || payload || {};

  const rawInv = Array.isArray(source.inventarios) ? source.inventarios : [];
  const rawItems = Array.isArray(source.inventarioItems) ? source.inventarioItems : [];
  const rawComp = Array.isArray(source.comprobantes) ? source.comprobantes : [];
  const rawArqueos = Array.isArray(source.arqueos) ? source.arqueos : [];
  const rawConfig = Array.isArray(source.config)
    ? source.config.filter((entry) => entry && typeof entry.clave === 'string')
    : [];

  let adjuntosFallidos = 0;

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

    if (base64 && !blob) {
      adjuntosFallidos += 1;
    }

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

    if (base64 && !blob) {
      adjuntosFallidos += 1;
    }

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

  const preparedArqueos = rawArqueos.map((arq) => {
    const rest = { ...arq };
    delete rest.id;
    return rest;
  });

  const idMap = new Map();
  let itemsRestaurados = 0;
  let itemsOmitidos = 0;
  let configRestaurados = 0;

  await db.transaction(
    'rw',
    [db.inventarios, db.inventarioItems, db.comprobantes, db.arqueos, db.config],
    async () => {
      if (modo === 'reemplazar') {
        await db.inventarioItems.clear();
        await db.comprobantes.clear();
        await db.inventarios.clear();
        await db.arqueos.clear();
        if (rawConfig.length > 0) {
          await db.config.clear();
        }
      }

      for (let i = 0; i < preparedInv.length; i += 1) {
        const entry = preparedInv[i];
        const newId = await db.inventarios.add(entry.record);
        if (entry.oldId !== undefined && entry.oldId !== null && entry.oldId !== '') {
          idMap.set(String(entry.oldId), newId);
        }
      }

      const itemsToAdd = [];
      for (let i = 0; i < preparedItems.length; i += 1) {
        const entry = preparedItems[i];
        const hasOldInvId =
          entry.oldInvId !== undefined && entry.oldInvId !== null && entry.oldInvId !== '';
        const mappedInvId = hasOldInvId ? idMap.get(String(entry.oldInvId)) : null;

        if (mappedInvId !== undefined && mappedInvId !== null) {
          itemsToAdd.push({
            ...entry.record,
            inventarioId: mappedInvId,
          });
        } else {
          itemsOmitidos += 1;
        }
      }

      if (itemsToAdd.length > 0) {
        await db.inventarioItems.bulkAdd(itemsToAdd);
        itemsRestaurados = itemsToAdd.length;
      }

      const compToAdd = preparedComp.map((entry) => {
        const hasOldInvId =
          entry.oldInvId !== undefined && entry.oldInvId !== null && entry.oldInvId !== '';
        const mappedInvId = hasOldInvId
          ? (idMap.get(String(entry.oldInvId)) ?? null)
          : null;
        return {
          ...entry.record,
          inventarioId: mappedInvId,
        };
      });

      if (compToAdd.length > 0) {
        await db.comprobantes.bulkAdd(compToAdd);
      }

      if (preparedArqueos.length > 0) {
        await db.arqueos.bulkAdd(preparedArqueos);
      }

      if (rawConfig.length > 0) {
        if (modo === 'reemplazar') {
          await db.config.bulkPut(rawConfig);
          configRestaurados = rawConfig.length;
        } else {
          const existingKeys = new Set(
            (await db.config.toArray()).map((entry) => entry.clave)
          );
          const toAdd = rawConfig.filter((entry) => !existingKeys.has(entry.clave));
          if (toAdd.length > 0) {
            await db.config.bulkPut(toAdd);
            configRestaurados = toAdd.length;
          }
        }
      }
    }
  );

  return {
    inventarios: preparedInv.length,
    inventarioItems: itemsRestaurados,
    comprobantes: preparedComp.length,
    arqueos: preparedArqueos.length,
    config: configRestaurados,
    itemsOmitidos,
    adjuntosFallidos,
  };
}

export async function vaciarBaseLocal({ incluirConfig = false } = {}) {
  await db.transaction(
    'rw',
    [db.inventarios, db.inventarioItems, db.comprobantes, db.arqueos, db.config],
    async () => {
      await db.inventarioItems.clear();
      await db.comprobantes.clear();
      await db.inventarios.clear();
      await db.arqueos.clear();
      if (incluirConfig) {
        await db.config.clear();
      }
    }
  );
}