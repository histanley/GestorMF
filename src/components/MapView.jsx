import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Navigation,
  MapPin,
  Clock,
  Fuel,
  ExternalLink,
  Car,
  Compass,
  Layers,
  LocateFixed,
  Maximize2,
  Radio,
  Users,
  X,
  Crosshair,
  Activity,
  MessageCircle,
  Eye,
  EyeOff,
  Calendar,
  FileText,
} from 'lucide-react';
import { getNavigationLinks, getMissionTotalKm, fetchRouteOSRM, formatDateBR, getMultiDayProgress, getMultiDayRestStatus } from '../utils/geo';
import { apiGetActiveGpsLocations, apiSendGpsLocation, apiStopGpsLocation } from '../utils/api';
import { confirmDialog, alertDialog } from '../utils/dialog';
import { watchNativePosition, requestLocationPermissions, isNativeApp } from '../utils/nativeBridge';

// Ícones personalizados SVG para Leaflet
const createBaseIcon = () => {
  return L.divIcon({
    className: 'custom-leaflet-marker base-marker',
    html: `
      <div class="marker-base-pulse"></div>
      <div class="marker-base-pulse-outer"></div>
      <div class="marker-base-pin">
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
      </div>
      <div class="marker-label">SEDE / BASE</div>
    `,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -24],
  });
};

const formatMemberRole = (role) => {
  if (!role) return 'Colaborador';
  const r = String(role).trim().toLowerCase();
  if (r === 'admin' || r === 'administrador') return 'Administrador';
  if (r === 'manager' || r === 'gestor') return 'Gestor';
  if (r === 'user' || r === 'usuário' || r === 'usuario') return 'Usuário';
  return role;
};

const createMissionIcon = (index, status) => {
  const isCompleted = status === 'Concluída' || status === 'Finalizado' || status === 'Finalizada';
  const isExecuting = status === 'Em Execução';
  const isPrep = status === 'Em Preparo' || status === 'Em Deslocamento' || status === 'Saiu';
  const colorClass = isCompleted
    ? 'marker-success'
    : isExecuting
      ? 'marker-danger'
      : isPrep
        ? 'marker-warning'
        : 'marker-primary';

  return L.divIcon({
    className: `custom-leaflet-marker mission-marker ${colorClass}`,
    html: `
      <div class="marker-mission-pin">
        <span>${index + 1}</span>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -20],
  });
};

export default function MapView({
  baseLocation,
  missions = [],
  selectedMissionId,
  onSelectMission,
  onOpenNewMissionAtCoord,
  onOpenDetailMission = null,
  theme = 'dark',
  userRole = 'admin',
  gpsPermissionState = 'unknown',
}) {
  const canViewFinancials = userRole === 'admin' || userRole === 'manager';
  // Regra de Privacidade: somente ADMINISTRADORES podem visualizar localização GPS e cercas dos colaboradores
  const canViewStaffGps = userRole === 'admin';
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const routePolylineRef = useRef(null);
  // Padrão: 'streets' (Cidade) no modo claro, 'dark' (Modo Escuro) no modo escuro
  const [mapLayerType, setMapLayerType] = useState(() => (theme === 'light' ? 'streets' : 'dark'));

  const tileLayerRef = useRef(null);
  const fetchingMissionsRef = useRef(new Set());
  const gpsMarkersGroupRef = useRef(null);
  const [activeGpsLocations, setActiveGpsLocations] = useState([]);
  const [isGpsRadarOpen, setIsGpsRadarOpen] = useState(false);
  const [showGeofences, setShowGeofences] = useState(true);
  // Visibilidade de colaboradores no mapa: por padrão inicia OCULTO (false) ao logar no sistema.
  // Gestores ou administradores podem clicar no botão para alternar para Visível.
  const [showStaffGpsMarkers, setShowStaffGpsMarkers] = useState(() => {
    try {
      const saved = sessionStorage.getItem('gestormf_staff_gps_visible');
      return saved === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleStaffGps = () => {
    setShowStaffGpsMarkers((prev) => {
      const next = !prev;
      try {
        sessionStorage.setItem('gestormf_staff_gps_visible', String(next));
      } catch {}
      return next;
    });
  };
  const [isSharingGps, setIsSharingGps] = useState(false);
  const gpsWatchIdRef = useRef(null);
  const hasInitialFitRef = useRef(false);
  const prevSelectedMissionIdRef = useRef(undefined);

  // Sincroniza a camada padrão do mapa sempre que o tema da aplicação mudar
  useEffect(() => {
    setMapLayerType(theme === 'light' ? 'streets' : 'dark');
  }, [theme]);

  // Inicializa mapa Leaflet
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      if (mapContainerRef.current._leaflet_id) {
        delete mapContainerRef.current._leaflet_id;
      }

      const initialLat = baseLocation?.lat || 2.825358;
      const initialLon = baseLocation?.lon || -60.731062;

      const map = L.map(mapContainerRef.current, {
        center: [initialLat, initialLon],
        zoom: 13,
        zoomControl: false,
      });

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      // Provedores de mapa gratuitos e estáveis sem necessidade de chave de API
      const tileUrl =
        mapLayerType === 'satellite'
          ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
          : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

      const tileLayer = L.tileLayer(tileUrl, {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; Esri',
      }).addTo(map);

      tileLayerRef.current = tileLayer;

      const markersGroup = L.layerGroup().addTo(map);
      markersLayerRef.current = markersGroup;

      // Evento de clique no mapa para cadastrar missão naquela coordenada
      map.on('click', (e) => {
        if (onOpenNewMissionAtCoord) {
          onOpenNewMissionAtCoord(e.latlng.lat, e.latlng.lng);
        }
      });

      // Marca que o usuário manipulou o mapa para não resetar nem desfazer o zoom com atualizações em tempo real
      map.on('movestart', () => {
        hasInitialFitRef.current = true;
      });
      map.on('zoomstart', () => {
        hasInitialFitRef.current = true;
      });

      // Garante redimensionamento correto do mapa no container
      setTimeout(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize({ pan: false });
        }
      }, 250);

      mapInstanceRef.current = map;
    }

    return () => {
      // Limpeza segura ao desmontar
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove();
        } catch (e) {
          console.warn('Erro seguro na desmontagem do Leaflet:', e);
        }
        mapInstanceRef.current = null;
        tileLayerRef.current = null;
        markersLayerRef.current = null;
        routePolylineRef.current = null;
      }
      if (gpsWatchIdRef.current !== null) {
        if (typeof gpsWatchIdRef.current === 'object' && gpsWatchIdRef.current.clear) {
          gpsWatchIdRef.current.clear();
        } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
          navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        }
        gpsWatchIdRef.current = null;
      }
    };
  }, []);

  // Altera estilo do TileLayer quando mapLayerType muda
  useEffect(() => {
    if (!mapInstanceRef.current || !tileLayerRef.current) return;

    if (mapLayerType === 'satellite') {
      tileLayerRef.current.setUrl('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}');
    } else {
      tileLayerRef.current.setUrl('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    }

    // Invalida tamanho para renderização perfeita e sem sobreposições
    const timer = setTimeout(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize({ pan: false });
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [mapLayerType]);

  // Atualiza Marcadores e Traçado da Rota Selecionada
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    // 1. Marcador da Base
    if (baseLocation && baseLocation.lat && baseLocation.lon) {
      const bLat = Number(baseLocation.lat);
      const bLon = Number(baseLocation.lon);
      if (!isNaN(bLat) && !isNaN(bLon)) {
        const baseMarker = L.marker([bLat, bLon], {
          icon: createBaseIcon(),
        }).addTo(markersGroup);

        baseMarker.bindPopup(`
          <div className="map-popup">
            <div className="popup-title">🏢 ${baseLocation.name || 'Sede MegaFilmes'}</div>
            <p className="popup-text">${baseLocation.address || 'Ponto de Partida e Retorno de Frotas'}</p>
            <div className="popup-coords">${bLat.toFixed(5)}, ${bLon.toFixed(5)} • Cerca Base: 250m</div>
          </div>
        `);

        // Cerca Virtual da Base Sede (250m)
        if (canViewStaffGps && showGeofences) {
          L.circle([bLat, bLon], {
            radius: 250,
            color: '#38bdf8',
            weight: 1.5,
            opacity: 0.75,
            dashArray: '5, 6',
            fillColor: '#38bdf8',
            fillOpacity: 0.08,
            interactive: true,
          })
            .bindTooltip('🏢 Cerca Virtual Base Sede (250m)', { sticky: true, direction: 'top' })
            .addTo(markersGroup);
        }
      }
    }

    // 2. Marcadores das Missões
    const bounds = [];
    if (baseLocation && !isNaN(Number(baseLocation.lat)) && !isNaN(Number(baseLocation.lon))) {
      bounds.push([Number(baseLocation.lat), Number(baseLocation.lon)]);
    }

    missions.forEach((m, idx) => {
      const mLat = Number(m.lat);
      const mLon = Number(m.lon);
      if (isNaN(mLat) || isNaN(mLon) || mLat === 0) return;
      bounds.push([mLat, mLon]);

      const marker = L.marker([mLat, mLon], {
        icon: createMissionIcon(idx, m.missionStatus),
      }).addTo(markersGroup);

      marker.on('click', () => {
        if (onSelectMission) onSelectMission(m.id);
      });

      const totalKm = getMissionTotalKm(m);
      const totalMin = m.roundTripDurationMinutes || (m.drivingDurationMinutes || 0) * 2;
      const isDone =
        m.missionStatus === 'Concluída' ||
        m.missionStatus === 'Finalizado' ||
        m.missionStatus === 'Finalizada';
      const isExec = m.missionStatus === 'Em Execução';
      const isPrep = m.missionStatus === 'Em Preparo';
      const isSelected = m.id === selectedMissionId;

      // Cerca Virtual do Evento no Mapa (visível para Admin/Gestor em missões ativas ou selecionada)
      if (canViewStaffGps && showGeofences && (isExec || isPrep || isSelected)) {
        const radiusM = Number(m.presenceRadiusM) || 400;
        const hasAuditAlert = Boolean(
          m.presenceAuditSummary?.earlyDepartureAlert ||
          m.presenceAuditSummary?.signalDropAlert ||
          m.presenceAuditSummary?.offSiteCheckoutAlert
        );
        const fenceColor = hasAuditAlert
          ? '#ef4444'
          : isExec
          ? '#10b981'
          : '#f59e0b';

        L.circle([mLat, mLon], {
          radius: radiusM,
          color: fenceColor,
          weight: isSelected ? 2.2 : 1.5,
          opacity: isSelected ? 0.9 : 0.65,
          dashArray: hasAuditAlert ? '4, 4' : '6, 6',
          fillColor: fenceColor,
          fillOpacity: isSelected ? 0.14 : 0.07,
          interactive: true,
        })
          .bindTooltip(
            `🎯 Cerca Virtual (${radiusM}m) • ${m.description}${hasAuditAlert ? ' ⚠️ Alerta GPS' : ''}`,
            { sticky: true, direction: 'top' }
          )
          .on('click', () => {
            if (onSelectMission) onSelectMission(m.id);
          })
          .addTo(markersGroup);
      }

      const multiDay = getMultiDayProgress(m.date, m.endDate);
      const multiDayRest = getMultiDayRestStatus(m);

      marker.bindPopup(`
        <div className="map-popup">
          <div style="display: flex; gap: 6px; align-items: center; margin-bottom: 6px; flex-wrap: wrap;">
            <div className="popup-badge ${isDone ? 'badge-success' : isExec ? 'badge-danger' : 'badge-warning'}">
              ${m.missionStatus || 'Agendada'}
            </div>
            ${multiDayRest && multiDayRest.isMultiDay && multiDayRest.inPeriod && isExec ? `
              <div style="background: ${multiDayRest.isResting ? 'rgba(56, 189, 248, 0.2)' : 'rgba(234, 179, 8, 0.2)'}; border: 1px solid ${multiDayRest.isResting ? '#38bdf8' : '#facc15'}; color: ${multiDayRest.isResting ? '#38bdf8' : '#facc15'}; font-weight: 800; font-size: 11px; padding: 2px 7px; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px;">
                ${multiDayRest.icon} ${multiDayRest.badgeText.toUpperCase()}
              </div>
            ` : ''}
            ${multiDay && multiDay.isMultiDay ? `
              <div style="background: linear-gradient(135deg, #d97706, #b45309); color: #fff; font-weight: 800; font-size: 11px; padding: 3px 8px; border-radius: 9999px; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 2px 6px rgba(217, 119, 6, 0.4);">
                📅 ${multiDay.badgeText.toUpperCase()}
              </div>
            ` : ''}
          </div>
          <h4 className="popup-title">${m.description}</h4>
          <p className="popup-subtitle">📍 ${m.locationName || m.address || 'Local'}</p>
          <div className="popup-grid">
            <div><strong>Data:</strong> ${multiDay && multiDay.isMultiDay ? `${formatDateBR(m.date)} a ${formatDateBR(m.endDate)} (${multiDay.badgeText})` : (formatDateBR(m.date) || '--')}</div>
            <div><strong>Horário:</strong> ${m.departureTime || '--'} -> ${m.returnTimeEstimated || m.arrivalTimeEstimated || '--'}</div>
            <div><strong>Equipe:</strong> ${m.teamNamesDisplay || '--'}${Array.isArray(m.guests) && m.guests.length > 0 ? ` + 👤 ${m.guests.map(g => typeof g === 'string' ? g : g.name).join(', ')} (Convidado)` : ''}</div>
            <div><strong>Viatura:</strong> ${m.transportType === 'client_vehicle' ? '🤝 Viatura do Contratante • 🛞 Motorista do Contratante' : (m.transportType === 'no_vehicle' ? '🚶 Sem Viatura (Transporte Próprio)' : (m.vehicleNameDisplay || 'Não definida') + (m.driverName ? ` • 🛞 ${m.driverName}` : ''))}</div>
            <div><strong>Distância (Ida/Volta):</strong> ${totalKm} km (${m.distanceKm || 0} km cada trecho)</div>
            <div><strong>Tempo (Ida/Volta):</strong> ~${totalMin} min (~${m.drivingDurationMinutes || 0} min por trecho)</div>
            ${m.transportType === 'client_vehicle' || m.transportType === 'no_vehicle' ? `
              <div><strong>Combustível:</strong> R$ 0,00 (Sem consumo da frota)</div>
            ` : `
              <div><strong>Combustível Est.:</strong> ${m.estimatedFuelLiters || 0} L (R$ ${Number(m.estimatedFuelCost || 0).toFixed(2)})</div>
            `}
          </div>
        </div>
      `);
    });

    // 3. Camada de Rotas Viárias (estilo Waze / Google Maps)
    if (routePolylineRef.current) {
      routePolylineRef.current.remove();
      routePolylineRef.current = null;
    }

    const routesGroup = L.layerGroup().addTo(map);
    routePolylineRef.current = routesGroup;

    // Desenha rotas secundárias sutis para as demais missões que possuem coordenadas
    missions.forEach((m) => {
      if (m.id === selectedMissionId) return;
      if (Array.isArray(m.routeCoordinates) && m.routeCoordinates.length > 2) {
        L.polyline(m.routeCoordinates, {
          color: '#06b6d4',
          weight: 3,
          opacity: 0.3,
          lineCap: 'round',
          lineJoin: 'round',
        })
          .on('click', () => {
            if (onSelectMission) onSelectMission(m.id);
          })
          .addTo(routesGroup);
      }
    });

    const isNewMissionSelected = Boolean(
      selectedMissionId && selectedMissionId !== prevSelectedMissionIdRef.current
    );
    prevSelectedMissionIdRef.current = selectedMissionId;

    const activeMission = missions.find((m) => m.id === selectedMissionId);
    if (activeMission && baseLocation?.lat && activeMission.lat) {
      const renderActiveRoute = (coords, returnCoords = []) => {
        if (!coords || !Array.isArray(coords) || coords.length === 0) return;

        // Borda escura (casing) estilo Google Maps / Waze para destacar a rua
        L.polyline(coords, {
          color: '#0b0f19',
          weight: 9,
          opacity: 0.85,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(routesGroup);

        // Linha principal de IDA (Dourado vibrante)
        const mainPoly = L.polyline(coords, {
          color: '#f59e0b',
          weight: 5,
          opacity: 0.98,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(routesGroup);

        // Se for Ida e Volta e houver trajeto de retorno pelas vias de mão única, desenha em Ciano tracejado
        if (activeMission.isRoundTrip && returnCoords && returnCoords.length > 2) {
          L.polyline(returnCoords, {
            color: '#06b6d4',
            weight: 3.5,
            opacity: 0.8,
            dashArray: '6, 8',
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(routesGroup);
        }

        // SÓ ajusta o enquadramento se o usuário tiver explicitamente clicado em uma nova missão!
        // Não desfaz o zoom ou movimentação manual que o usuário realizou no mapa.
        if (isNewMissionSelected) {
          try {
            const polyBounds = mainPoly.getBounds();
            if (polyBounds.isValid()) {
              map.fitBounds(polyBounds, { padding: [50, 50], maxZoom: 15 });
            }
          } catch (e) {
            console.warn('Erro ao ajustar enquadramento da rota:', e);
          }
        }
      };

      if (activeMission.routeCoordinates && activeMission.routeCoordinates.length > 1) {
        renderActiveRoute(activeMission.routeCoordinates, activeMission.returnCoordinates);
      } else if (!fetchingMissionsRef.current.has(activeMission.id)) {
        fetchingMissionsRef.current.add(activeMission.id);
        fetchRouteOSRM(baseLocation.lat, baseLocation.lon, activeMission.lat, activeMission.lon)
          .then((res) => {
            if (res && res.coordinates && res.coordinates.length > 1) {
              renderActiveRoute(res.coordinates, res.returnCoordinates);
            }
          })
          .catch((err) => {
            console.warn('Não foi possível obter rota instantânea:', err);
          });
      }
    } else if (bounds.length > 1 && !hasInitialFitRef.current) {
      // SÓ ajusta o enquadramento geral na PRIMEIRA vez que o mapa é montado
      // Preserva 100% o zoom e posicionamento manual do usuário nas atualizações seguintes
      hasInitialFitRef.current = true;
      try {
        const latLngBounds = L.latLngBounds(bounds);
        if (latLngBounds.isValid()) {
          map.fitBounds(latLngBounds, { padding: [50, 50], maxZoom: 14 });
        }
      } catch (e) {
        console.warn('Erro ao ajustar enquadramento do mapa:', e);
      }
    }
  }, [missions, baseLocation, selectedMissionId, showGeofences, canViewStaffGps]);

  // Cálculo de distância haversine em metros entre duas coordenadas
  const getDistanceMeters = (lat1, lon1, lat2, lon2) => {
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  // Polling de Posições GPS ativas dos operadores em campo (a cada 10s)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!gpsMarkersGroupRef.current) {
      gpsMarkersGroupRef.current = L.layerGroup().addTo(map);
    }

    // Regra: Apenas Administradores e Gestores têm acesso a ver posições de colaboradores em campo
    if (!canViewStaffGps) {
      if (gpsMarkersGroupRef.current) {
        gpsMarkersGroupRef.current.clearLayers();
      }
      setActiveGpsLocations([]);
      return;
    }

    const fetchGpsPositions = async () => {
      try {
        const res = await apiGetActiveGpsLocations();
        if (!res.success || !Array.isArray(res.locations)) return;

        // Exibe todas as posições válidas de colaboradores transmitindo GPS (excluindo administradores)
        const validLocations = res.locations.filter((loc) => {
          if (!loc || !loc.lat || !loc.lon || isNaN(loc.lat) || isNaN(loc.lon)) return false;
          const uRole = String(loc.userRole || '').trim().toLowerCase();
          const mRole = String(loc.memberRole || '').trim().toLowerCase();
          if (uRole === 'admin' || uRole === 'administrador') return false;
          if (mRole === 'admin' || mRole === 'administrador') return false;
          return true;
        });

        setActiveGpsLocations(validLocations);

        if (gpsMarkersGroupRef.current) {
          gpsMarkersGroupRef.current.clearLayers();
        }

        // Filtro de exibição no mapa: se o usuário desativou a exibição no mapa, não desenha os pins
        if (!showStaffGpsMarkers) {
          return;
        }

        // Agrupamento (Clustering) de colaboradores no mesmo lugar (distância <= 75 metros)
        const clusters = [];
        const visited = new Set();
        for (let i = 0; i < validLocations.length; i++) {
          if (visited.has(i)) continue;
          const group = [validLocations[i]];
          visited.add(i);
          for (let j = i + 1; j < validLocations.length; j++) {
            if (visited.has(j)) continue;
            const dist = getDistanceMeters(validLocations[i].lat, validLocations[i].lon, validLocations[j].lat, validLocations[j].lon);
            if (dist <= 75) {
              group.push(validLocations[j]);
              visited.add(j);
            }
          }
          clusters.push(group);
        }

        // Renderiza cada grupo ou pin individual
        clusters.forEach((group) => {
          // Se houver 3 ou mais colaboradores juntos: renderiza ícone de grupo com contador
          if (group.length >= 3) {
            const avgLat = group.reduce((acc, c) => acc + c.lat, 0) / group.length;
            const avgLon = group.reduce((acc, c) => acc + c.lon, 0) / group.length;

            const clusterIcon = L.divIcon({
              className: 'custom-staff-cluster-marker',
              html: `
                <div class="staff-cluster-pulse"></div>
                <div class="staff-cluster-badge">
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                  <span class="cluster-count">${group.length}</span>
                </div>
              `,
              iconSize: [44, 44],
              iconAnchor: [22, 22],
              popupAnchor: [0, -24],
            });

            const clusterMarker = L.marker([avgLat, avgLon], { icon: clusterIcon });

            const membersListHtml = group.map((loc) => {
              const isLive = loc.isLive !== false && (loc.secondsAgo ?? 0) <= 180;
              const ageMins = Math.max(1, Math.round((loc.secondsAgo || 0) / 60));
              const ageDisplay = ageMins >= 60 ? `${Math.floor(ageMins / 60)}h${ageMins % 60 > 0 ? String(ageMins % 60).padStart(2, '0') : ''}` : `${ageMins} min`;
              const speedKmh = Math.max(0, Math.round(Number(loc.speed || 0) * 3.6));
              const isMoving = isLive && speedKmh > 3;
              const statusText = isLive
                ? (isMoving ? `${speedKmh} km/h` : 'Parado (Ao Vivo)')
                : `Últ. sinal há ${ageDisplay}`;
              const initials = (loc.memberName || 'C').split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase();
              const avatarInner = loc.memberPhoto
                ? `<img src="${loc.memberPhoto}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;" alt="" />`
                : `<span style="font-weight:800;font-size:11px;color:#fff;">${initials}</span>`;
              const phoneDigits = (loc.memberPhone || '').replace(/\D/g, '');
              const whatsappBtn = phoneDigits
                ? `<a href="https://wa.me/55${phoneDigits}" target="_blank" rel="noreferrer" style="padding:4px 8px;border-radius:6px;background:#25d366;color:#fff;text-decoration:none;font-weight:600;font-size:0.72rem;display:inline-flex;align-items:center;gap:3px;flex-shrink:0;">💬 WhatsApp</a>`
                : '';
              const missionTag = loc.missionTitle
                ? `<div class="staff-popup-mission-tag" style="font-size:0.7rem;color:#f59e0b;margin-top:2px;font-weight:600;">🎯 ${loc.missionTitle}</div>`
                : '';

              return `
                <div class="staff-cluster-row" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid rgba(148,163,184,0.18);">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                    <div style="width:32px;height:32px;border-radius:50%;background:#06b6d4;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">
                      ${avatarInner}
                    </div>
                    <div style="min-width:0;">
                      <strong class="staff-popup-name" style="font-size:0.83rem;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${loc.memberName}</strong>
                      <span class="staff-popup-role" style="font-size:0.7rem;opacity:0.8;display:block;">${formatMemberRole(loc.memberRole)} • <span style="color:${isMoving ? '#10b981' : '#f59e0b'};font-weight:600;">${statusText}</span></span>
                      ${missionTag}
                    </div>
                  </div>
                  <div>
                    ${whatsappBtn}
                  </div>
                </div>
              `;
            }).join('');

            const clusterPopupHtml = `
              <div class="staff-cluster-popup" style="min-width:270px;max-width:320px;font-family:inherit;padding:4px;">
                <div class="staff-cluster-header" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(148,163,184,0.22);">
                  <span style="padding:3px 8px;border-radius:12px;background:rgba(245,158,11,0.2);color:#f59e0b;font-weight:800;font-size:0.78rem;">
                    👥 ${group.length} Colaboradores Juntos
                  </span>
                  <span style="font-size:0.7rem;opacity:0.7;">Mesmo Ponto</span>
                </div>
                <div style="max-height:240px;overflow-y:auto;padding-right:4px;">
                  ${membersListHtml}
                </div>
              </div>
            `;

            clusterMarker.bindPopup(clusterPopupHtml);
            clusterMarker.addTo(gpsMarkersGroupRef.current);
          } else {
            // Menos de 3 colaboradores: exibe cada um com seu pin individual
            group.forEach((loc) => {
              if (!loc.lat || !loc.lon) return;

              const isLive = loc.isLive !== false && (loc.secondsAgo ?? 0) <= 180;
              const ageMins = Math.max(1, Math.round((loc.secondsAgo || 0) / 60));
              const ageDisplay = ageMins >= 60 ? `${Math.floor(ageMins / 60)}h${ageMins % 60 > 0 ? String(ageMins % 60).padStart(2, '0') : ''}` : `${ageMins} min`;
              const speedKmh = Math.max(0, Math.round(Number(loc.speed || 0) * 3.6));
              const isMoving = isLive && speedKmh > 3;
              const statusText = isLive
                ? (isMoving ? `${speedKmh} km/h` : 'Parado')
                : `Há ${ageDisplay}`;
              const liveBadgeHtml = isLive
                ? `<span style="padding:2px 8px;border-radius:12px;background:rgba(6,182,212,0.18);color:#06b6d4;font-weight:700;font-size:0.72rem;">📍 GPS Ao Vivo</span>`
                : `<span style="padding:2px 8px;border-radius:12px;background:rgba(245,158,11,0.18);color:#f59e0b;font-weight:700;font-size:0.72rem;">🕒 Sinal há ${ageDisplay}</span>`;
              const initials = (loc.memberName || 'C').split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase();

              const avatarInner = loc.memberPhoto
                ? `<img src="${loc.memberPhoto}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;" alt="" />`
                : `<span style="font-weight:800;font-size:12px;color:#fff;">${initials}</span>`;

              const staffIcon = L.divIcon({
                className: 'custom-staff-live-marker',
                html: `
                  <div class="staff-radar-pulse ${isMoving ? 'pulse-moving' : 'pulse-standing'}"></div>
                  <div class="staff-radar-circle ${isMoving ? 'is-moving' : 'is-stopped'}">
                    ${avatarInner}
                    <div class="staff-status-dot ${isMoving ? 'is-moving' : 'is-stopped'}"></div>
                  </div>
                  <div class="staff-radar-tag">
                    <span class="staff-tag-name">${(loc.memberName || '').split(' ')[0]}</span>
                    <span class="staff-tag-speed ${isMoving ? 'speed-fast' : 'speed-stop'}">${statusText}</span>
                  </div>
                `,
                iconSize: [44, 44],
                iconAnchor: [22, 22],
                popupAnchor: [0, -24],
              });

              const mPin = L.marker([loc.lat, loc.lon], { icon: staffIcon });

              const batteryBadge = loc.batteryPercent !== null
                ? `<span style="display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border-radius:10px;background:rgba(255,255,255,0.08);font-size:0.75rem;">🔋 ${loc.batteryPercent}%</span>`
                : '';

              const phoneDigits = (loc.memberPhone || '').replace(/\D/g, '');
              const whatsappBtn = phoneDigits
                ? `<a href="https://wa.me/55${phoneDigits}" target="_blank" rel="noreferrer" style="display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border-radius:6px;background:#25d366;color:#fff;text-decoration:none;font-weight:600;font-size:0.75rem;">💬 WhatsApp</a>`
                : '';

              const missionInfo = loc.missionTitle
                ? `<div class="staff-popup-mission" style="margin:8px 0;padding:8px;border-radius:6px;border-left:3px solid #f59e0b;font-size:0.75rem;">
                    <div class="staff-popup-mission-label" style="opacity:0.7;font-size:0.68rem;text-transform:uppercase;letter-spacing:0.5px;">Missão Vinculada</div>
                    <strong style="color:#f59e0b;display:block;margin-top:2px;">${loc.missionTitle}</strong>
                  </div>`
                : '';

              const popupHtml = `
                <div class="staff-single-popup" style="min-width:220px;font-family:inherit;padding:4px;">
                  <div style="display:flex;align-items:center;gap:9px;margin-bottom:6px;">
                    <div style="width:38px;height:38px;border-radius:50%;overflow:hidden;background:#06b6d4;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;border:2px solid #06b6d4;">
                      ${avatarInner}
                    </div>
                    <div>
                      <h4 class="staff-popup-name" style="margin:0;font-size:0.92rem;font-weight:700;line-height:1.2;">${loc.memberName}</h4>
                      <div class="staff-popup-role" style="font-size:0.72rem;opacity:0.8;margin-top:2px;">${formatMemberRole(loc.memberRole)} • ${loc.memberCompany || 'MegaFilmes'}</div>
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;margin:8px 0;flex-wrap:wrap;">
                    ${liveBadgeHtml}
                    <span class="staff-popup-status" style="font-size:0.75rem;font-weight:600;opacity:0.9;">${statusText}</span>
                    ${batteryBadge}
                  </div>
                  ${missionInfo}
                  <div class="staff-popup-footer" style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.2);">
                    <small style="opacity:0.65;font-size:0.68rem;">Precisão: ±${Math.round(loc.accuracy || 5)}m</small>
                    ${whatsappBtn}
                  </div>
                </div>
              `;

              mPin.bindPopup(popupHtml);
              mPin.addTo(gpsMarkersGroupRef.current);
            });
          }
        });
      } catch (err) {
        // silencioso
      }
    };

    fetchGpsPositions();
    const interval = setInterval(fetchGpsPositions, 10000);
    return () => clearInterval(interval);
  }, [canViewStaffGps, showStaffGpsMarkers]);

  // Alternador de Compartilhamento Consentido de GPS (LGPD / Privacidade / Alta Precisão Nativa)
  const handleToggleGpsSharing = async () => {
    if (userRole === 'admin') {
      await alertDialog({
        title: 'Rastreamento Desnecessário',
        message: 'Administradores não são localizados via GPS. Apenas Gestores e Usuários em campo transmitem coordenadas.',
        variant: 'info',
      });
      return;
    }
    if (isSharingGps) {
      if (gpsWatchIdRef.current !== null) {
        if (typeof gpsWatchIdRef.current === 'object' && gpsWatchIdRef.current.clear) {
          gpsWatchIdRef.current.clear();
        } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
          navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        }
        gpsWatchIdRef.current = null;
      }
      setIsSharingGps(false);
      apiStopGpsLocation().catch(() => {});
      await alertDialog({
        title: 'GPS Desativado',
        message: 'Compartilhamento de localização GPS encerrado com sucesso.',
        variant: 'info',
      });
    } else {
      const hasPermission = await requestLocationPermissions();
      if (!hasPermission) {
        await alertDialog({
          title: 'Permissão de GPS Necessária',
          message: 'Não foi possível acessar o GPS. Por favor, autorize o acesso à localização nas configurações do seu aparelho ou navegador.',
          variant: 'warning',
        });
        return;
      }

      const confirmed = await confirmDialog({
        title: 'Compartilhamento de GPS',
        message: 'Deseja ativar o compartilhamento de sua localização GPS durante a missão?',
        description: 'Suas coordenadas serão transmitidas com consentimento para a central e desativadas automaticamente ao finalizar.',
        confirmText: 'Ativar GPS',
        cancelText: 'Cancelar',
        variant: 'info',
      });

      if (confirmed) {
        setIsSharingGps(true);
        const watchHandle = await watchNativePosition(
          (pos) => {
            const { latitude, longitude, speed, heading, accuracy } = pos.coords;
            apiSendGpsLocation({
              lat: latitude,
              lon: longitude,
              speed: speed || 0,
              heading: heading || 0,
              accuracy: accuracy || 0,
              missionId: selectedMissionId || null,
              isActive: true
            }).catch(() => {});
          },
          (err) => {
            console.warn('Erro ao obter GPS nativo:', err);
            setIsSharingGps(false);
            alertDialog({
              title: 'Erro de Sinal GPS',
              message: 'Não foi possível obter a localização. Verifique se o GPS do aparelho está ativado.',
              variant: 'warning',
            });
          },
          { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
        );
        gpsWatchIdRef.current = watchHandle;
      }
    }
  };

  const activeMission = missions.find((m) => m.id === selectedMissionId);

  // Diagnóstico do Radar: colaboradores escalados em missões Em Execução / Em Preparo que estão SEM sinal GPS
  const offlineActiveCrew = React.useMemo(() => {
    if (!canViewStaffGps || !Array.isArray(missions)) return [];
    const activeIds = new Set(activeGpsLocations.map((l) => String(l.memberId || '').trim()).filter(Boolean));
    const activeNames = new Set(
      activeGpsLocations.map((l) => String(l.memberName || '').trim().toLowerCase()).filter(Boolean)
    );

    const seenById = new Set();
    const seenByName = new Set();
    const result = [];
    missions.forEach((m) => {
      if (m.missionStatus !== 'Em Execução' && m.missionStatus !== 'Em Preparo') return;
      const addCandidate = (id, name, role = '', photoUrl = null) => {
        const cleanName = String(name || '').trim();
        const cleanId = id ? String(id).trim() : '';
        if (!cleanName && !cleanId) return;
        const nameKey = cleanName.toLowerCase();
        if (cleanId && activeIds.has(cleanId)) return;
        if (nameKey && activeNames.has(nameKey)) return;
        // Evita duplicar por primeiro nome se já estiver ativo
        if (nameKey && [...activeNames].some((an) => an === nameKey || an.startsWith(nameKey + ' ') || nameKey.startsWith(an + ' '))) {
          return;
        }
        // Deduplica por ID E por nome normalizado (evita motorista + equipe aparecerem 2x)
        if (cleanId && seenById.has(cleanId)) return;
        if (nameKey && seenByName.has(nameKey)) return;
        if (cleanId) seenById.add(cleanId);
        if (nameKey) seenByName.add(nameKey);
        result.push({
          key: cleanId || nameKey,
          name: cleanName || cleanId,
          role: role || 'Equipe de Campo',
          photoUrl,
          missionTitle: m.description || 'Missão Ativa',
          missionStatus: m.missionStatus,
        });
      };

      if (Array.isArray(m.teamMembers) && m.teamMembers.length > 0) {
        m.teamMembers.forEach((tm) => addCandidate(tm.id, tm.name, tm.role, tm.photoUrl || tm.photo_url));
      } else if (m.teamNamesDisplay) {
        String(m.teamNamesDisplay)
          .split(/[,•+]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((nm) => addCandidate(null, nm, 'Equipe de Campo', null));
      }
      if (m.driverId || m.driverName) {
        addCandidate(m.driverId, m.driverName, 'Motorista', null);
      }
      if (Array.isArray(m.vehicleAllocations)) {
        m.vehicleAllocations.forEach((al) => {
          if (al?.driverId || al?.driverName) {
            addCandidate(al.driverId, al.driverName, 'Motorista', null);
          }
        });
      }
    });

    return result;
  }, [canViewStaffGps, missions, activeGpsLocations]);
  const navLinks = activeMission && baseLocation
    ? getNavigationLinks(baseLocation.lat, baseLocation.lon, activeMission.lat, activeMission.lon)
    : null;

  return (
    <div className="map-view-wrapper">
      {/* Barra Superior Flutuante do Mapa */}
      <div className="map-floating-header">
        <div className="map-title-box">
          <div className="pulse-dot"></div>
          <div>
            <span className="map-title">Monitoramento de Frotas & Missões</span>
            <span className="map-subtitle">MegaFilmes & Mega Print - Rotas e Deslocamentos</span>
          </div>
        </div>

        <div className="map-header-controls">
          <button
            className={`map-control-btn ${mapLayerType === 'streets' ? 'active' : ''}`}
            onClick={() => setMapLayerType('streets')}
            title="Visualização Limpa / Colorida"
          >
            <Compass size={14} /> Cidade
          </button>
          <button
            className={`map-control-btn ${mapLayerType === 'dark' ? 'active' : ''}`}
            onClick={() => setMapLayerType('dark')}
            title="Visualização Escura Noturna"
          >
            <Layers size={14} /> Modo Escuro
          </button>
          <button
            className={`map-control-btn ${mapLayerType === 'satellite' ? 'active' : ''}`}
            onClick={() => setMapLayerType('satellite')}
            title="Visualização Satélite"
          >
            <Maximize2 size={14} /> Satélite
          </button>

          <button
            className="map-control-btn btn-recenter"
            onClick={() => {
              if (mapInstanceRef.current && baseLocation?.lat) {
                mapInstanceRef.current.setView([baseLocation.lat, baseLocation.lon], 14, { animate: true });
              }
            }}
            title="Centralizar na Base"
          >
            <LocateFixed size={14} /> Base Sede
          </button>

          {/* Filtro de Cercas Virtuais GPS no Mapa (Apenas Administrador e Gestor) */}
          {canViewStaffGps && (
            <button
              type="button"
              className={`map-control-btn ${showGeofences ? 'active' : ''}`}
              onClick={() => setShowGeofences((prev) => !prev)}
              title={showGeofences ? 'Ocultar círculos das cercas virtuais GPS' : 'Exibir círculos das cercas virtuais GPS no mapa'}
            >
              <span>🎯 {showGeofences ? 'Cercas: ON' : 'Cercas: OFF'}</span>
            </button>
          )}

          {/* Filtro para Permitir ou Ocultar Colaboradores no Mapa (Apenas Administrador e Gestor) */}
          {canViewStaffGps && (
            <button
              type="button"
              className={`map-control-btn ${showStaffGpsMarkers ? 'active' : ''}`}
              onClick={handleToggleStaffGps}
              title={showStaffGpsMarkers ? 'Ocultar marcadores de colaboradores no mapa' : 'Exibir marcadores de colaboradores no mapa'}
            >
              {showStaffGpsMarkers ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>{showStaffGpsMarkers ? 'GPS Equipe: Visível' : 'GPS Equipe: Oculto'}</span>
            </button>
          )}

          {/* Botão Radar GPS em Tempo Real da Equipe (Apenas Administrador e Gestor) */}
          {canViewStaffGps && (
            <button
              type="button"
              className={`map-control-btn gps-radar-toggle-btn ${isGpsRadarOpen ? 'active' : ''} ${activeGpsLocations.length > 0 ? 'has-online' : ''}`}
              onClick={() => setIsGpsRadarOpen((prev) => !prev)}
              title="Ver lista de colaboradores com GPS transmitindo em tempo real"
            >
              <span className={`radar-indicator-dot ${activeGpsLocations.length > 0 ? 'is-pulsing' : ''}`} />
              <span>📡 {activeGpsLocations.length} em Campo</span>
            </button>
          )}

          {/* Colaboradores de campo: Indicador real da permissão e transmissão GPS */}
          {!canViewStaffGps && (
            <button
              type="button"
              className={`map-control-btn ${gpsPermissionState === 'granted' ? 'active-pulse-green' : ''}`}
              style={{
                borderColor:
                  gpsPermissionState === 'denied'
                    ? '#ef4444'
                    : gpsPermissionState === 'granted'
                    ? '#10b981'
                    : '#f59e0b',
                color:
                  gpsPermissionState === 'denied'
                    ? '#ef4444'
                    : gpsPermissionState === 'granted'
                    ? '#10b981'
                    : '#f59e0b',
                cursor: gpsPermissionState === 'granted' ? 'default' : 'pointer',
              }}
              onClick={async () => {
                if (gpsPermissionState === 'granted') return;
                const granted = await requestLocationPermissions();
                if (!granted) {
                  await alertDialog({
                    title: 'Permissão de GPS Necessária',
                    message: 'O acesso à localização está bloqueado no navegador/aparelho. Libere a permissão de Localização nas configurações do site ou aplicativo e recarregue a página.',
                    variant: 'warning',
                  });
                }
              }}
              title={
                gpsPermissionState === 'denied'
                  ? 'Permissão de GPS bloqueada. Clique para instruções de liberação.'
                  : gpsPermissionState === 'granted'
                  ? 'Sua localização está sendo compartilhada automaticamente com a central'
                  : 'Aguardando captura inicial de coordenadas GPS'
              }
            >
              <Radio size={14} />
              <span>
                {gpsPermissionState === 'denied'
                  ? 'GPS Bloqueado'
                  : gpsPermissionState === 'granted'
                  ? 'GPS Automático Ativo'
                  : 'GPS Aguardando Sinal'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Painel Flutuante do Radar GPS de Colaboradores em Campo (Apenas Administrador e Gestor) */}
      {canViewStaffGps && isGpsRadarOpen && (
        <div className="map-gps-radar-panel">
          <div className="mrp-header">
            <div className="mrp-title">
              <span className="radar-indicator-dot is-pulsing"></span>
              <strong>Radar GPS • Colaboradores Ao Vivo</strong>
              <span className="mrp-count-badge">{activeGpsLocations.length}</span>
            </div>
            <button
              type="button"
              className="mrp-close-btn"
              onClick={() => setIsGpsRadarOpen(false)}
              title="Fechar Radar"
            >
              <X size={15} />
            </button>
          </div>

          <div style={{ overflowY: 'auto', maxHeight: '420px', flex: 1, minHeight: 0 }}>
            {activeGpsLocations.length === 0 ? (
              <div className="mrp-empty">
                <Users size={28} style={{ opacity: 0.35, marginBottom: '6px' }} />
                <div>Nenhum colaborador com GPS ativo no momento.</div>
                <small>
                  A localização é transmitida automaticamente em tempo real quando os membros acessam o sistema no smartphone.
                </small>
              </div>
            ) : (
              <div className="mrp-list" style={{ maxHeight: 'none', overflow: 'visible' }}>
              {activeGpsLocations.map((loc) => {
                const isLive = loc.isLive !== false && (loc.secondsAgo ?? 0) <= 180;
                const ageMins = Math.max(1, Math.round((loc.secondsAgo || 0) / 60));
                const ageDisplay = ageMins >= 60 ? `${Math.floor(ageMins / 60)}h${ageMins % 60 > 0 ? String(ageMins % 60).padStart(2, '0') : ''}` : `${ageMins} min`;
                const speedKmh = Math.max(0, Math.round(Number(loc.speed || 0) * 3.6));
                const isMoving = isLive && speedKmh > 3;
                const initials = (loc.memberName || 'C').split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase();
                const phoneDigits = (loc.memberPhone || '').replace(/\D/g, '');

                return (
                  <div
                    key={loc.memberId || loc.id}
                    className="mrp-item"
                    onClick={() => {
                      if (mapInstanceRef.current && loc.lat && loc.lon) {
                        mapInstanceRef.current.flyTo([loc.lat, loc.lon], 16, { animate: true, duration: 1.2 });
                      }
                    }}
                    title="Clique para aproximar no mapa"
                  >
                    <div className="mrp-avatar-box">
                      {loc.memberPhoto ? (
                        <img src={loc.memberPhoto} alt={loc.memberName} className="mrp-avatar-img" />
                      ) : (
                        <span className="mrp-avatar-initials">{initials}</span>
                      )}
                      <span className={`mrp-live-dot ${isMoving ? 'is-moving' : 'is-stopped'}`} />
                    </div>

                    <div className="mrp-info">
                      <div className="mrp-name">{loc.memberName}</div>
                      <div className="mrp-role">
                        {formatMemberRole(loc.memberRole)} •{' '}
                        <span className={isMoving ? 'mrp-speed-moving' : 'mrp-speed-stopped'}>
                          {isLive
                            ? (isMoving ? `🚗 ${speedKmh} km/h` : '🛑 Parado')
                            : `🕒 Sinal há ${ageDisplay}`}
                        </span>
                      </div>
                      {loc.missionTitle && (
                        <div className="mrp-mission-tag">🎯 {loc.missionTitle}</div>
                      )}
                    </div>

                    <div className="mrp-actions" onClick={(e) => e.stopPropagation()}>
                      {phoneDigits && (
                        <a
                          href={`https://wa.me/55${phoneDigits}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mrp-action-btn mrp-wa"
                          title="Conversar no WhatsApp"
                        >
                          <MessageCircle size={14} />
                        </a>
                      )}
                      <button
                        type="button"
                        className="mrp-action-btn mrp-fly"
                        onClick={() => {
                          if (mapInstanceRef.current && loc.lat && loc.lon) {
                            mapInstanceRef.current.flyTo([loc.lat, loc.lon], 16, { animate: true, duration: 1.2 });
                          }
                        }}
                        title="Focalizar no mapa"
                      >
                        <Crosshair size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

            {/* Seção Diagnóstica: Escalados em Missão Ativa sem Sinal GPS */}
            {offlineActiveCrew.length > 0 && (
              <div
                style={{
                  marginTop: '6px',
                  padding: '10px 12px 12px',
                  borderTop: '1px dashed rgba(148, 163, 184, 0.25)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '8px',
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    color: '#fca5a5',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  <span>⚠️ Escalados em Missão sem Sinal</span>
                  <span
                    style={{
                      padding: '1px 7px',
                      borderRadius: '999px',
                      background: 'rgba(239, 68, 68, 0.2)',
                      color: '#fca5a5',
                    }}
                  >
                    {offlineActiveCrew.length}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {offlineActiveCrew.map((oc) => (
                    <div
                      key={oc.key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        padding: '7px 10px',
                        borderRadius: '8px',
                        background: 'rgba(239, 68, 68, 0.08)',
                        border: '1px solid rgba(239, 68, 68, 0.25)',
                        fontSize: '0.75rem',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: 'block', color: '#f8fafc', fontSize: '0.79rem' }}>
                          {oc.name}
                        </strong>
                        <small style={{ color: '#94a3b8', fontSize: '0.69rem' }}>
                          📍 {oc.missionTitle}
                        </small>
                      </div>
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: '999px',
                          background: 'rgba(239, 68, 68, 0.16)',
                          color: '#fca5a5',
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ⚫ Sem sinal
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Container Leaflet */}
      <div ref={mapContainerRef} className={`leaflet-map-canvas tile-mode-${mapLayerType}`} />

      {/* Dica de clique rápido para cadastrar */}
      <div className="map-instruction-pill">
        💡 <em>Dica:</em> Clique em qualquer ponto do mapa para criar uma missão com as coordenadas exatas!
      </div>

      {/* Card Flutuante de Detalhes da Missão Selecionada */}
      {activeMission && (
        <div className="map-mission-floating-card">
          <div className="card-top-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span
                className={`mission-tag-status tag-${(activeMission.missionStatus || 'Agendada')
                  .toLowerCase()
                  .replace(/\s+/g, '-')}`}
              >
                <span className="status-indicator-dot"></span>
                {activeMission.missionStatus || 'Agendada'}
              </span>
              {(() => {
                const mRest = getMultiDayRestStatus(activeMission);
                if (!mRest || !mRest.isMultiDay || !mRest.inPeriod) return null;
                if (activeMission.missionStatus !== 'Em Execução' && activeMission.missionStatus !== 'Em Preparo') return null;
                return (
                  <span
                    style={{
                      background: mRest.isResting ? 'rgba(56, 189, 248, 0.16)' : 'rgba(234, 179, 8, 0.16)',
                      border: mRest.isResting ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(234, 179, 8, 0.45)',
                      color: mRest.isResting ? '#38bdf8' : '#facc15',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                    title={mRest.description}
                  >
                    <span>{mRest.icon}</span>
                    <span>{mRest.badgeText}</span>
                  </span>
                );
              })()}
              <span className="floating-card-date-badge">
                📅 {Boolean(activeMission.isMultiDay && activeMission.endDate && activeMission.endDate !== activeMission.date)
                  ? `${formatDateBR(activeMission.date)} a ${formatDateBR(activeMission.endDate)}`
                  : formatDateBR(activeMission.date)}
              </span>
            </div>
            <button className="card-close-btn" onClick={() => onSelectMission(null)} title="Fechar Detalhes">
              ✕
            </button>
          </div>

          <div className="card-body-scrollable">
            <h3 className="card-mission-title">{activeMission.description}</h3>
            {(() => {
              const multiDay = getMultiDayProgress(activeMission.date, activeMission.endDate);
              if (!multiDay || !multiDay.isMultiDay) return null;
              return (
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'linear-gradient(135deg, #d97706, #b45309)',
                  color: '#ffffff',
                  padding: '5px 12px',
                  borderRadius: '8px',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  marginTop: '4px',
                  marginBottom: '10px',
                  boxShadow: '0 2px 10px rgba(217, 119, 6, 0.35)',
                  letterSpacing: '0.3px',
                }}>
                  <Calendar size={13} />
                  <span>{multiDay.badgeText.toUpperCase()} ({multiDay.dateSpan})</span>
                </div>
              );
            })()}
            <div className="card-mission-location">
              <MapPin size={14} className="icon-accent" />
              <span>{activeMission.locationName || activeMission.address}</span>
            </div>

            <div className="card-metrics-grid">
              <div className="metric-item highlight-date-item">
                <div className="metric-label">
                  <Calendar size={13} /> Data da Missão
                </div>
                <div className="metric-value">
                  {Boolean(activeMission.isMultiDay && activeMission.endDate && activeMission.endDate !== activeMission.date)
                    ? `${formatDateBR(activeMission.date)} a ${formatDateBR(activeMission.endDate)}`
                    : formatDateBR(activeMission.date)}
                  <span className="metric-sub">
                    Saída: {activeMission.departureTime || '--:--'} • Prev. Retorno: {activeMission.returnTimeEstimated || activeMission.arrivalTimeEstimated || '--:--'}
                  </span>
                </div>
              </div>

              <div className="metric-item">
                <div className="metric-label">
                  <Navigation size={13} /> Distância (Ida e Volta)
                </div>
                <div className="metric-value">
                  {getMissionTotalKm(activeMission)} km
                  <span className="metric-sub">
                    ({activeMission.distanceKm || 0} km ida + {activeMission.returnDistanceKm || activeMission.distanceKm || 0} km volta)
                  </span>
                </div>
              </div>

              <div className="metric-item">
                <div className="metric-label">
                  <Clock size={13} /> Tempo (Ida e Volta)
                </div>
                <div className="metric-value">
                  ~{activeMission.roundTripDurationMinutes || (activeMission.drivingDurationMinutes || 0) * 2} min
                  <span className="metric-sub">
                    (~{activeMission.drivingDurationMinutes || 0} min/trecho • Saída: {activeMission.departureTime})
                  </span>
                </div>
              </div>

              <div className="metric-item">
                <div className="metric-label">
                  <Car size={13} /> {activeMission.transportType === 'client_vehicle' ? 'Transporte' : 'Viatura & Motorista'}
                </div>
                <div className="metric-value">
                  {activeMission.transportType === 'client_vehicle' ? (
                    <span style={{ color: '#34d399', fontWeight: 700 }}>
                      🤝 Viatura do Contratante
                    </span>
                  ) : activeMission.transportType === 'no_vehicle' ? (
                    <span style={{ color: '#c084fc', fontWeight: 700 }}>
                      🚶 Sem Viatura (Transporte Próprio)
                    </span>
                  ) : (
                    activeMission.vehicleNameDisplay || 'Não alocada'
                  )}
                  {activeMission.transportType === 'client_vehicle' ? (
                    <span className="metric-sub" style={{ color: '#34d399' }}>
                      🛞 Motorista da Equipe do Contratante (Colaborador MF é integrante técnico)
                    </span>
                  ) : activeMission.driverName ? (
                    <span className="metric-sub" style={{ color: 'var(--accent-cyan)' }}>
                      🛞 Motorista: {activeMission.driverName}
                    </span>
                  ) : null}
                </div>
              </div>

              {canViewFinancials && (
                <div className="metric-item">
                  <div className="metric-label">
                    <Fuel size={13} /> Combustível
                  </div>
                  <div className="metric-value highlight-fuel">
                    {activeMission.transportType === 'client_vehicle' || activeMission.transportType === 'no_vehicle' ? (
                      <>
                        0 L
                        <span className="metric-sub">R$ 0,00 (Cliente Fornece)</span>
                      </>
                    ) : (
                      <>
                        {activeMission.estimatedFuelLiters || 0} L
                        <span className="metric-sub">R$ {activeMission.estimatedFuelCost || '0.00'}</span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="card-team-info">
              <span className="team-label">Equipe Escalada:</span>
              <span className="team-names">{activeMission.teamNamesDisplay || 'Nenhum membro atribuído'}</span>
            </div>
          </div>

          <div className="card-actions-wrapper">
            <button
              type="button"
              className="btn-card-detail-mission"
              onClick={() => onOpenDetailMission && onOpenDetailMission(activeMission)}
              title="Abrir Detalhes e Ficha Completa da Missão"
            >
              <FileText size={15} /> Detalhes da Missão
            </button>

            {navLinks && (
              <div className="card-nav-actions">
                <a
                  href={navLinks.googleMaps}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-nav-external google-maps"
                >
                  <ExternalLink size={14} /> Abrir Google Maps
                </a>
                <a
                  href={navLinks.waze}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-nav-external waze"
                >
                  <ExternalLink size={14} /> Abrir Waze
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
