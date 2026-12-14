// ==============================================================================
// GestorMF - Ponte Nativa Híbrida (Capacitor Android / iOS / Web)
// ==============================================================================
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { BackgroundGeolocation } from '@capgo/background-geolocation';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';

let bgTrackingActive = false;
let bgNativeDeliveryConfigured = false;

const OFFLINE_GPS_QUEUE_KEY = 'gestormf_native_offline_gps_v1';
const MAX_QUEUE_SIZE = 500; // Proteção contra consumo excessivo de armazenamento

/**
 * Retorna se a aplicação está rodando em ambiente nativo (APK Android ou iOS)
 */
export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch (e) {
    return false;
  }
}

/**
 * Retorna a plataforma atual: 'android' | 'ios' | 'web'
 */
export function getAppPlatform() {
  try {
    return Capacitor.getPlatform();
  } catch (e) {
    return 'web';
  }
}

/**
 * Inicializa ouvintes nativos de ciclo de vida (quando o app volta do segundo plano)
 */
export function initNativeLifecycleListeners(onResumeCallback) {
  if (!isNativeApp()) return () => {};

  try {
    const listenerPromise = App.addListener('appStateChange', (state) => {
      if (state.isActive && typeof onResumeCallback === 'function') {
        onResumeCallback();
      }
    });

    return () => {
      listenerPromise.then((handle) => handle.remove()).catch(() => {});
    };
  } catch (e) {
    return () => {};
  }
}

/**
 * Solicita permissões de localização (com suporte nativo no Android e iOS,
 * incluindo permissão de segundo plano "Permitir o tempo todo" e notificação do serviço)
 */
export async function requestLocationPermissions({ includeBackground = false } = {}) {
  if (isNativeApp()) {
    let grantedForeground = false;
    try {
      const current = await Geolocation.checkPermissions();
      if (current?.location === 'granted' || current?.coarseLocation === 'granted') {
        grantedForeground = true;
      } else {
        const status = await Geolocation.requestPermissions({
          permissions: ['location']
        });
        grantedForeground = status?.location === 'granted' || status?.coarseLocation === 'granted';
      }
    } catch (e) {
      console.warn('[NativeBridge] Erro ao solicitar permissões nativas:', e);
    }

    if (includeBackground) {
      try {
        const bgStatus = await BackgroundGeolocation.requestPermissions({
          permissions: ['location', 'backgroundLocation', 'notification']
        });
        if (bgStatus?.location === 'granted') {
          grantedForeground = true;
        }
      } catch (e) {
        // Alguns aparelhos ou versões tratam backgroundLocation apenas na tela do sistema
      }
    }

    return grantedForeground;
  }

  // Fallback para Web / PC
  if (typeof navigator !== 'undefined' && 'permissions' in navigator) {
    try {
      const res = await navigator.permissions.query({ name: 'geolocation' });
      return res.state === 'granted' || res.state === 'prompt';
    } catch (e) {}
  }
  return true;
}

/**
 * Obtém a posição atual do sensor GPS com alta precisão e fallback automático
 * para triangulação Wi-Fi / Torres Celulares em ambientes internos (galpão, igreja, auditório, estúdio).
 */
export async function getNativePosition(options = {}) {
  const capturedAt = new Date().toISOString();
  const maxAge = options?.fresh ? 0 : (options?.maximumAge ?? 5000);
  const timeoutMs = options?.timeout ?? 12000;
  const highAccTimeout = Math.min(timeoutMs, 7500);

  const mapCoords = (pos, isNative) => ({
    lat: pos.coords.latitude,
    lon: pos.coords.longitude,
    speed:
      pos.coords.speed !== null && pos.coords.speed !== undefined && pos.coords.speed >= 0
        ? Math.round(pos.coords.speed * 3.6 * 10) / 10
        : 0, // km/h
    speedMs:
      pos.coords.speed !== null && pos.coords.speed !== undefined && pos.coords.speed >= 0
        ? pos.coords.speed
        : 0, // m/s
    heading: pos.coords.heading || 0,
    accuracy: Math.round(pos.coords.accuracy || 0),
    capturedAt: pos.timestamp ? new Date(pos.timestamp).toISOString() : capturedAt,
    isNative,
    platform: isNative ? getAppPlatform() : 'web',
  });

  if (isNativeApp()) {
    try {
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: highAccTimeout,
        maximumAge: maxAge,
      });
      return mapCoords(pos, true);
    } catch (errHigh) {
      // Fallback indoor/rede no plugin nativo (Wi-Fi / Torres Celulares) quando sem visada de satélite
      try {
        const posNet = await Geolocation.getCurrentPosition({
          enableHighAccuracy: false,
          timeout: 8000,
          maximumAge: Math.max(maxAge, 30000),
        });
        return mapCoords(posNet, true);
      } catch (errLow) {
        console.warn('[NativeBridge] Erro ao capturar posição nativa (alta/rede):', errLow || errHigh);
      }
    }
  }

  // Fallback padrão Web (com segunda tentativa via rede se o GPS puro der timeout)
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return reject(new Error('Geolocalização não suportada neste dispositivo.'));
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(mapCoords(pos, false)),
      (err) => {
        if (err && err.code === 1) {
          return reject(err); // Permissão negada explicitamente
        }
        navigator.geolocation.getCurrentPosition(
          (posFallback) => resolve(mapCoords(posFallback, false)),
          (errFallback) => reject(errFallback || err),
          {
            enableHighAccuracy: false,
            timeout: 8000,
            maximumAge: Math.max(maxAge, 30000),
          }
        );
      },
      {
        enableHighAccuracy: true,
        timeout: highAccTimeout,
        maximumAge: maxAge,
      }
    );
  });
}

/**
 * Força captura GPS fresca (sem cache) garantindo solicitação de permissão prévia.
 */
export async function getFreshGpsPosition() {
  await requestLocationPermissions().catch(() => {});
  return await getNativePosition({ fresh: true, timeout: 14000 });
}

/**
 * Monitora continuamente o deslocamento do colaborador em tempo real.
 * Em apps nativos (iOS e Android), usa o plugin nativo Capacitor Geolocation,
 * evitando que o WebKit exiba caixas de diálogo em inglês ou da webview.
 */
export async function watchNativePosition(onPosition, onError, options = {}) {
  if (isNativeApp()) {
    try {
      const watchId = await Geolocation.watchPosition(
        {
          enableHighAccuracy: true,
          timeout: options.timeout || 15000,
          maximumAge: options.maximumAge || 10000
        },
        (pos, err) => {
          if (err) {
            if (typeof onError === 'function') onError(err);
            return;
          }
          if (pos && typeof onPosition === 'function') {
            onPosition({
              coords: {
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                speed: pos.coords.speed !== null && pos.coords.speed !== undefined ? pos.coords.speed : 0,
                heading: pos.coords.heading || 0,
                accuracy: pos.coords.accuracy || 0,
              },
              timestamp: pos.timestamp || Date.now()
            });
          }
        }
      );

      return {
        clear: () => {
          if (watchId) {
            Geolocation.clearWatch({ id: watchId }).catch(() => {});
          }
        }
      };
    } catch (e) {
      console.warn('[NativeBridge] Erro ao iniciar monitoramento nativo:', e);
    }
  }

  // Fallback padrão Web
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    const id = navigator.geolocation.watchPosition(onPosition, onError, options);
    return {
      clear: () => {
        navigator.geolocation.clearWatch(id);
      }
    };
  }
  return { clear: () => {} };
}

/**
 * Fila Offline Persistente: Armazena pontos quando o veículo estiver sem sinal de internet
 */
export async function enqueueOfflineGpsPoint(point) {
  try {
    const raw = await Preferences.get({ key: OFFLINE_GPS_QUEUE_KEY });
    const queue = raw.value ? JSON.parse(raw.value) : [];

    // Mantém no máximo MAX_QUEUE_SIZE para não saturar memória
    if (queue.length >= MAX_QUEUE_SIZE) {
      queue.shift();
    }

    queue.push({
      ...point,
      id: 'pt-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7)
    });

    await Preferences.set({
      key: OFFLINE_GPS_QUEUE_KEY,
      value: JSON.stringify(queue)
    });
  } catch (e) {
    // Fallback localStorage
    try {
      const q = JSON.parse(localStorage.getItem(OFFLINE_GPS_QUEUE_KEY) || '[]');
      if (q.length >= MAX_QUEUE_SIZE) q.shift();
      q.push(point);
      localStorage.setItem(OFFLINE_GPS_QUEUE_KEY, JSON.stringify(q));
    } catch (err) {}
  }
}

/**
 * Envia todos os pontos pendentes da fila offline assim que a conexão restabelecer
 */
export async function flushOfflineGpsQueue(senderFunction) {
  if (typeof senderFunction !== 'function') return;

  let queue = [];
  try {
    const raw = await Preferences.get({ key: OFFLINE_GPS_QUEUE_KEY });
    queue = raw.value ? JSON.parse(raw.value) : [];
  } catch (e) {
    try {
      queue = JSON.parse(localStorage.getItem(OFFLINE_GPS_QUEUE_KEY) || '[]');
    } catch (err) {}
  }

  if (queue.length === 0) return;

  const remaining = [];
  for (const point of queue) {
    try {
      const success = await senderFunction(point);
      if (!success) {
        remaining.push(point);
      }
    } catch (e) {
      remaining.push(point);
    }
  }

  try {
    await Preferences.set({
      key: OFFLINE_GPS_QUEUE_KEY,
      value: JSON.stringify(remaining)
    });
  } catch (e) {
    try {
      localStorage.setItem(OFFLINE_GPS_QUEUE_KEY, JSON.stringify(remaining));
    } catch (err) {}
  }
}

/**
 * Inicia rastreamento GPS NATIVO em segundo plano (Android Foreground Service + iOS Background Location).
 * Deve ser ativado APENAS enquanto o colaborador possui missão ativa (Em Preparo / Em Execução).
 * Entrega pontos tanto para o callback JS quanto por POST nativo direto ao servidor mesmo com a tela bloqueada.
 */
export async function startNativeBackgroundMissionTracking({
  apiUrl = 'https://gestormf.shop/api/gps.php',
  authToken = '',
  csrfToken = '',
  missionTitle = '',
  onPosition = null,
  onError = null,
} = {}) {
  if (!isNativeApp()) return false;

  const hasValidToken = Boolean(authToken && String(authToken).trim().length >= 16);
  const headers = hasValidToken
    ? {
        Authorization: `Bearer ${authToken}`,
        'X-GPS-Token': authToken,
        'X-Requested-With': 'GestorMF-App',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        'Content-Type': 'application/json',
      }
    : {
        'X-Requested-With': 'GestorMF-App',
        'Content-Type': 'application/json',
      };

  try {
    // Se já estava ativo mas sem URL nativa configurada e agora temos authToken, reinicia para ativar entrega nativa com tela apagada
    if (bgTrackingActive && hasValidToken && !bgNativeDeliveryConfigured) {
      try {
        await BackgroundGeolocation.stop();
      } catch (e) {}
      bgTrackingActive = false;
    }

    if (bgTrackingActive) {
      if (hasValidToken) {
        await BackgroundGeolocation.updateHeaders({ headers }).catch(() => {});
      }
      return true;
    }

    // Garante solicitação de permissão de localização em segundo plano + notificação do serviço
    await requestLocationPermissions({ includeBackground: true }).catch(() => {});

    const subtitle = missionTitle
      ? `Missão ativa: ${missionTitle} • Conectado à Central`
      : 'Conectado à Central MegaGestão • GPS Operacional Ativo';

    await BackgroundGeolocation.start(
      {
        backgroundTitle: 'MegaGestão • GPS Operacional',
        backgroundMessage: subtitle,
        requestPermissions: true,
        stale: true,
        distanceFilter: 0,
        minIntervalMs: 20000,
        networkFallback: true,
        url: hasValidToken ? apiUrl : undefined,
        headers,
      },
      (location, error) => {
        if (error) {
          if (typeof onError === 'function') onError(error);
          return;
        }
        if (location && typeof onPosition === 'function') {
          onPosition({
            coords: {
              latitude: location.latitude,
              longitude: location.longitude,
              speed: location.speed !== null && location.speed !== undefined ? location.speed : 0,
              heading: location.bearing !== null && location.bearing !== undefined ? location.bearing : 0,
              accuracy: location.accuracy || 0,
            },
            simulated: Boolean(location.simulated),
            timestamp: location.time || Date.now(),
          });
        }
      }
    );

    bgTrackingActive = true;
    bgNativeDeliveryConfigured = hasValidToken;
    return true;
  } catch (err) {
    // Se o serviço sticky do Android já estava rodando após recarregar a WebView, sincroniza os cabeçalhos
    if (err && (err.code === 'ALREADY_STARTED' || String(err.message || '').includes('already started'))) {
      bgTrackingActive = true;
      if (hasValidToken) {
        bgNativeDeliveryConfigured = true;
        await BackgroundGeolocation.updateHeaders({ headers }).catch(() => {});
      }
      return true;
    }
    console.warn('[NativeBridge] Falha ao iniciar BackgroundGeolocation nativo:', err);
    if (typeof onError === 'function') onError(err);
    return false;
  }
}

/**
 * Encerra o serviço nativo de rastreamento em segundo plano quando o usuário sai da conta.
 */
export async function stopNativeBackgroundMissionTracking() {
  if (!isNativeApp()) return;
  try {
    await BackgroundGeolocation.stop();
  } catch (err) {
    if (bgTrackingActive) {
      console.warn('[NativeBridge] Erro ao encerrar BackgroundGeolocation:', err);
    }
  } finally {
    bgTrackingActive = false;
    bgNativeDeliveryConfigured = false;
  }
}


