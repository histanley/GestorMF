import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  MapPin,
  Fuel,
  RotateCcw,
  Download,
  Upload,
  LocateFixed,
  Search,
  User,
  Building2,
  Palette,
  Tag,
  Car,
  ListChecks,
  FileText,
  Phone,
  ImagePlus,
  X,
  Plus,
  Edit2,
  Trash2,
  Save,
  Check,
  AlertTriangle,
  ChevronRight,
  Sliders,
  ShieldCheck,
  RefreshCw,
  Loader2,
  Database,
  Image as ImageIcon,
  Lock,
  Bot,
  Sparkles,
} from 'lucide-react';
import MegaRobot from './mega/MegaRobot';
import { MEGA_AVATAR_MODELS } from './mega/megaExpressions';
import {
  apiGetAuditLogs,
  apiGetBackupStats,
  apiDownloadBackup,
  apiDownloadFullJsonBackup,
  apiRestoreBackup,
} from '../utils/api';
import { searchAddressNominatim } from '../utils/geo';
import { confirmDialog, alertDialog } from '../utils/dialog';
import { SYSTEM_VERSION, SYSTEM_RELEASE_NAME } from '../utils/version';
import { getNativePosition } from '../utils/nativeBridge';

function SectionTitle({ icon: Icon, label, compact = false }) {
  return (
    <div className={`settings-section-title ${compact ? 'is-compact' : ''}`}>
      {Icon && <Icon size={compact ? 14 : 15} />}
      <span>{label}</span>
    </div>
  );
}

function EditableList({ items = [], onAdd, onRename, onDelete, placeholder = 'Nova entrada...' }) {
  const [newItem, setNewItem] = useState('');
  const [editingIdx, setEditingIdx] = useState(null);
  const [editingVal, setEditingVal] = useState('');

  const handleAdd = () => {
    const trimmed = newItem.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewItem('');
  };

  const handleSaveEdit = (original) => {
    const trimmed = editingVal.trim();
    if (trimmed && trimmed !== original) onRename(original, trimmed);
    setEditingIdx(null);
  };

  return (
    <div className="editable-list">
      <div className="editable-list-add-row">
        <input
          className="editable-list-input"
          type="text"
          placeholder={placeholder}
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
        />
        <button type="button" className="btn-primary btn-sm" onClick={handleAdd} disabled={!newItem.trim()}>
          <Plus size={13} /> Adicionar
        </button>
      </div>
      <div className="editable-list-items">
        {items.length === 0 && (
          <p className="editable-list-empty">Nenhum item cadastrado ainda.</p>
        )}
        {items.map((item, idx) => (
          <div key={idx} className="editable-list-item">
            {editingIdx === idx ? (
              <>
                <input
                  className="editable-list-edit-input"
                  type="text"
                  value={editingVal}
                  autoFocus
                  onChange={(e) => setEditingVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveEdit(item);
                    if (e.key === 'Escape') setEditingIdx(null);
                  }}
                />
                <button type="button" className="btn-icon-action text-green" onClick={() => handleSaveEdit(item)} title="Salvar">
                  <Save size={13} />
                </button>
                <button type="button" className="btn-icon-action" onClick={() => setEditingIdx(null)} title="Cancelar">
                  <X size={13} />
                </button>
              </>
            ) : (
              <>
                <span className="editable-list-item-text">{item}</span>
                <div className="editable-list-item-actions">
                  <button
                    type="button"
                    className="btn-icon-action"
                    onClick={() => {
                      setEditingIdx(idx);
                      setEditingVal(item);
                    }}
                    title="Renomear"
                  >
                    <Edit2 size={13} />
                  </button>
                  <button type="button" className="btn-icon-action text-danger" onClick={() => onDelete(item)} title="Excluir">
                    <Trash2 size={13} />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function parseBrlNumber(val, fallback = 0) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') return isNaN(val) ? fallback : val;
  const str = String(val).trim().replace(/\s/g, '').replace('R$', '').replace(',', '.');
  const num = parseFloat(str);
  return isNaN(num) ? fallback : num;
}

export function formatPhoneMask(val) {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}

export function formatCnpjMask(val) {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '').slice(0, 14);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
}

function formatBytesSize(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SettingsModal({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  onResetDemoData,
  members = [],
  allDataToExport,
  onImportData,
  roles = [],
  onAddRole,
  onUpdateRole,
  onDeleteRole,
  currentUser = null,
}) {
  const isAdmin = String(currentUser?.role || '').toUpperCase() === 'ADMIN';
  // Sede / Base em primeiro lugar por padrão
  const [activeTab, setActiveTab] = useState('sede');
  const [megaPreviewExpr, setMegaPreviewExpr] = useState('idle');

  const [formData, setFormData] = useState({
    companyName: settings?.companyName || 'MegaFilmes & Mega Print',
    tagline: settings?.tagline || 'Sistema de Agendas, Equipes e Viaturas',
    phone: formatPhoneMask(settings?.phone || '(95) 99999-9999'),
    email: settings?.email || 'contato@megafilmes.com.br',
    website: settings?.website || 'https://megafilmes.com.br',
    cnpj: formatCnpjMask(settings?.cnpj || '00.000.000/0001-00'),
    fuelPricePerLiter: settings?.fuelPricePerLiter || 6.45,
    gasolinePricePerLiter: String(settings?.gasolinePricePerLiter ?? (settings?.fuelPricePerLiter || 6.45)).replace('.', ','),
    dieselPricePerLiter: String(settings?.dieselPricePerLiter ?? 6.89).replace('.', ','),
    electricPricePerKwh: String(settings?.electricPricePerKwh ?? 0.95).replace('.', ','),
    defaultAutonomy: settings?.defaultAutonomy || 10,
    baseName: settings?.baseLocation?.name || 'Sede MegaFilmes & Mega Print',
    baseAddress: settings?.baseLocation?.address || 'R. Sardinha, 1061 - Tancredo Neves, Boa Vista - RR, 69314-117',
    baseLat: settings?.baseLocation?.lat ?? 2.8293822995808733,
    baseLon: settings?.baseLocation?.lon ?? -60.730887232802566,
    accentColor: settings?.accentColor || '#f59e0b',
    accentColorSecondary: settings?.accentColorSecondary || '#06b6d4',
    logoUrl: settings?.logoUrl || '',
    megaAvatarModel: settings?.megaAvatarModel || 'model1',
  });

  const [companies, setCompanies] = useState(
    settings?.companies || ['MegaFilmes', 'Mega Print']
  );
  const [missionStatuses, setMissionStatuses] = useState(
    settings?.missionStatuses || ['Agendada', 'Em Preparo', 'Em Execução', 'Pendente', 'Finalizada']
  );
  const [editionStatuses, setEditionStatuses] = useState(
    settings?.editionStatuses || ['Pendente', 'Em Edição', 'Edição Concluída', 'Entregue', 'Não se aplica']
  );
  const [vehicleTypes, setVehicleTypes] = useState(
    settings?.vehicleTypes || [
      'Hatch / Produção Leve',
      'Picape / Carga',
      'Furgão / Entregas e Fachadas',
      'Minivan / Equipe Completa',
      'SUV / Terreno',
      'Van / Transporte',
    ]
  );

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current && settings) {
      setActiveTab('sede');
      setFormData({
        companyName: settings.companyName || 'MegaFilmes & Mega Print',
        tagline: settings.tagline || 'Sistema de Agendas, Equipes e Viaturas',
        phone: formatPhoneMask(settings.phone || '(95) 99999-9999'),
        email: settings.email || 'contato@megafilmes.com.br',
        website: settings.website || 'https://megafilmes.com.br',
        cnpj: formatCnpjMask(settings.cnpj || '00.000.000/0001-00'),
        fuelPricePerLiter: settings.fuelPricePerLiter || 6.45,
        gasolinePricePerLiter: String(settings.gasolinePricePerLiter ?? (settings.fuelPricePerLiter || 6.45)).replace('.', ','),
        dieselPricePerLiter: String(settings.dieselPricePerLiter ?? 6.89).replace('.', ','),
        electricPricePerKwh: String(settings.electricPricePerKwh ?? 0.95).replace('.', ','),
        defaultAutonomy: settings.defaultAutonomy || 10,
        baseName: settings.baseLocation?.name || 'Sede MegaFilmes & Mega Print',
        baseAddress: settings.baseLocation?.address || 'R. Sardinha, 1061 - Tancredo Neves, Boa Vista - RR, 69314-117',
        baseLat: settings.baseLocation?.lat ?? 2.8293822995808733,
        baseLon: settings.baseLocation?.lon ?? -60.730887232802566,
        accentColor: settings.accentColor || '#f59e0b',
        accentColorSecondary: settings.accentColorSecondary || '#06b6d4',
        logoUrl: settings.logoUrl || '',
        megaAvatarModel: settings.megaAvatarModel || 'model1',
      });
      if (settings.companies) setCompanies(settings.companies);
      if (settings.missionStatuses) setMissionStatuses(settings.missionStatuses);
      if (settings.editionStatuses) setEditionStatuses(settings.editionStatuses);
      if (settings.vehicleTypes) setVehicleTypes(settings.vehicleTypes);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, settings]);

  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isDownloadingJson, setIsDownloadingJson] = useState(false);
  const [isDownloadingSnapshot, setIsDownloadingSnapshot] = useState(false);
  const [backupStats, setBackupStats] = useState(null);
  const [backupStatsLoading, setBackupStatsLoading] = useState(false);
  const logoInputRef = useRef(null);
  const saveSuccessTimerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      setSaveSuccess(false);
      if (saveSuccessTimerRef.current) {
        clearTimeout(saveSuccessTimerRef.current);
        saveSuccessTimerRef.current = null;
      }
    }
    return () => {
      if (saveSuccessTimerRef.current) {
        clearTimeout(saveSuccessTimerRef.current);
        saveSuccessTimerRef.current = null;
      }
    };
  }, [isOpen]);

  const loadBackupStats = async () => {
    setBackupStatsLoading(true);
    try {
      const res = await apiGetBackupStats();
      if (res?.success && res?.stats) {
        setBackupStats(res.stats);
      }
    } catch (_) {
      // Fallback para contadores locais
    } finally {
      setBackupStatsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'backup') {
      loadBackupStats();
    }
  }, [isOpen, activeTab]);

  const handleDetectGPS = async () => {
    setGpsLoading(true);
    try {
      const pos = await getNativePosition();
      setFormData((prev) => ({
        ...prev,
        baseLat: parseFloat(Number(pos.lat).toFixed(6)),
        baseLon: parseFloat(Number(pos.lon).toFixed(6)),
      }));
    } catch (err) {
      alertDialog({
        title: 'Erro de GPS',
        message: 'Não foi possível obter coordenadas: ' + (err.message || 'Verifique as permissões de localização do dispositivo.'),
        variant: 'warning',
      });
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSearchAddress = async () => {
    if (!formData.baseAddress) return;
    setIsSearching(true);
    const res = await searchAddressNominatim(formData.baseAddress);
    setSearchResults(res);
    setIsSearching(false);
  };

  const handleApplyAddress = (item) => {
    setFormData((prev) => ({ ...prev, baseAddress: item.name, baseLat: item.lat, baseLon: item.lon }));
    setSearchResults([]);
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 2 * 1024 * 1024) {
      await alertDialog({
        title: 'Tamanho da Imagem',
        message: 'Logotipo muito grande. Use uma imagem menor que 2 MB.',
        variant: 'warning',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => setFormData((prev) => ({ ...prev, logoUrl: ev.target.result }));
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    const gasPrice = parseBrlNumber(formData.gasolinePricePerLiter, 6.45);
    const diePrice = parseBrlNumber(formData.dieselPricePerLiter, 6.89);
    const elecPrice = parseBrlNumber(formData.electricPricePerKwh, 0.95);
    const autonomy = parseBrlNumber(formData.defaultAutonomy, 10);

    onSaveSettings({
      ...settings,
      companyName: (formData.companyName || '').trim() || 'MegaFilmes & Mega Print',
      tagline: formData.tagline,
      phone: formData.phone,
      email: formData.email,
      website: formData.website,
      cnpj: formData.cnpj,
      fuelPricePerLiter: gasPrice,
      gasolinePricePerLiter: gasPrice,
      dieselPricePerLiter: diePrice,
      electricPricePerKwh: elecPrice,
      defaultAutonomy: autonomy,
      accentColor: formData.accentColor || '#f59e0b',
      accentColorSecondary: formData.accentColorSecondary || '#06b6d4',
      logoUrl: formData.logoUrl || '',
      megaAvatarModel: isAdmin ? (formData.megaAvatarModel || 'model1') : (settings?.megaAvatarModel || 'model1'),
      companies,
      missionStatuses,
      editionStatuses,
      vehicleTypes,
      baseLocation: {
        name: formData.baseName,
        address: formData.baseAddress,
        lat: parseFloat(formData.baseLat) || 2.829382,
        lon: parseFloat(formData.baseLon) || -60.730887,
      },
    });
    setSaveSuccess(true);
    if (saveSuccessTimerRef.current) {
      clearTimeout(saveSuccessTimerRef.current);
    }
    saveSuccessTimerRef.current = setTimeout(() => {
      setSaveSuccess(false);
      saveSuccessTimerRef.current = null;
    }, 2000);
  };

  const handleExportFullJson = async () => {
    setIsDownloadingJson(true);
    try {
      const info = await apiDownloadFullJsonBackup();
      await alertDialog({
        title: 'Backup Total Concluído',
        message: `Arquivo ${info?.filename || 'JSON'} baixado com sucesso (${formatBytesSize(info?.sizeBytes || 0)}) contendo todas as tabelas do MySQL, módulos Mega Print e todas as imagens do servidor.`,
        variant: 'success',
      });
    } catch (err) {
      await alertDialog({
        title: 'Erro no Download do Backup',
        message: err.message || 'Falha ao gerar backup completo no servidor.',
        variant: 'danger',
      });
    } finally {
      setIsDownloadingJson(false);
    }
  };

  const handleExportEncryptedSnapshot = async () => {
    setIsDownloadingSnapshot(true);
    try {
      const info = await apiDownloadBackup();
      await alertDialog({
        title: 'Snapshot Oficial Baixado',
        message: `Snapshot criptografado (AES-256-GCM) gerado com sucesso (${formatBytesSize(info?.sizeBytes || 0)}), incluindo dados integrais e imagens físicas.`,
        variant: 'success',
      });
    } catch (err) {
      await alertDialog({
        title: 'Erro no Snapshot',
        message: err.message || 'Falha ao gerar snapshot criptografado.',
        variant: 'danger',
      });
    } finally {
      setIsDownloadingSnapshot(false);
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    let parsed = null;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch (_) {
      await alertDialog({
        title: 'Arquivo Inválido',
        message: 'Não foi possível ler o arquivo selecionado. Certifique-se de enviar um .json ou .enc.json gerado pelo GestorMF.',
        variant: 'danger',
      });
      return;
    }

    const isEncrypted = parsed?.format === 'aes-256-gcm-encrypted' && parsed?.payload;
    const isPlainBackup = !!(
      parsed?.missions ||
      parsed?.vehicles ||
      parsed?.tables ||
      parsed?.data ||
      parsed?.settings ||
      parsed?.megaprint_sales
    );

    if (!isEncrypted && !isPlainBackup) {
      await alertDialog({
        title: 'Formato Incompatível',
        message: 'O arquivo JSON selecionado não pertence ao formato oficial de backup do GestorMF.',
        variant: 'danger',
      });
      return;
    }

    const fileImagesCount = Array.isArray(parsed?.uploaded_files)
      ? parsed.uploaded_files.length
      : Array.isArray(parsed?.tables?.uploaded_files)
      ? parsed.tables.uploaded_files.length
      : 0;

    const confirmMsg = isEncrypted
      ? 'Deseja restaurar este Snapshot Criptografado Oficial?\n\nTodas as tabelas do banco MySQL e todas as imagens/anexos físicos serão sincronizados integralmente.'
      : `Deseja restaurar este Backup Total (${formatBytesSize(file.size)}${fileImagesCount > 0 ? ` • ${fileImagesCount} imagens físicas` : ''}) no servidor?\n\nTodos os dados de missões, viaturas, colaboradores, Mega Print, configurações e imagens serão restaurados.`;

    const confirmed = await confirmDialog({
      title: 'Confirmar Restauração Total',
      message: confirmMsg,
      confirmText: 'Restaurar Tudo',
      variant: 'danger',
    });

    if (!confirmed) return;

    setIsRestoring(true);
    try {
      const res = await apiRestoreBackup(file);
      if (!res || res.success === false) {
        throw new Error(res?.error || 'Falha ao restaurar o backup no banco de dados.');
      }

      if (typeof onImportData === 'function' && !isEncrypted) {
        const plainData = parsed.tables || parsed.data || parsed;
        if (plainData.missions || plainData.vehicles || plainData.settings) {
          onImportData(plainData);
        }
      }

      const rc = res.restoredCounts || {};
      const summaryLines = [
        rc.missions !== undefined ? `• ${rc.missions} missões` : null,
        rc.vehicles !== undefined ? `• ${rc.vehicles} viaturas` : null,
        rc.members !== undefined ? `• ${rc.members} colaboradores` : null,
        rc.megaprintSales !== undefined || rc.megaprintQuotes !== undefined
          ? `• ${(rc.megaprintQuotes || 0) + (rc.megaprintSales || 0)} orçamentos/vendas Mega Print`
          : null,
        rc.uploadedFiles !== undefined ? `• ${rc.uploadedFiles} imagens e anexos físicos` : null,
      ]
        .filter(Boolean)
        .join('\n');

      setIsRestoring(false);
      await alertDialog({
        title: 'Backup Restaurado com Sucesso',
        message: 'Banco de dados, configurações e imagens restaurados com 100% de integridade!',
        description: summaryLines || undefined,
        variant: 'success',
      });

      onClose();
      window.location.reload();
    } catch (err) {
      setIsRestoring(false);
      await alertDialog({
        title: 'Erro na Restauração',
        message: err.message || 'Erro ao restaurar backup no servidor.',
        variant: 'danger',
      });
    }
  };

  // Sede / Base em primeiro lugar; todas as etiquetas sem quebra de linha
  const TABS = [
    { id: 'sede', icon: MapPin, label: 'Sede / Base' },
    { id: 'empresa', icon: Building2, label: 'Empresa & Visual' },
    ...(isAdmin ? [{ id: 'mega_ia', icon: Bot, label: 'Aparência IA (Mega)' }] : []),
    { id: 'combustivel', icon: Fuel, label: 'Combustível & Frota' },
    { id: 'funcoes_status', icon: ListChecks, label: 'Funções & Status' },
    { id: 'backup', icon: Database, label: 'Backup Total' },
    { id: 'auditoria', icon: ShieldCheck, label: 'Auditoria' },
  ];

  // ---- Trilha de Auditoria ----
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditModuleFilter, setAuditModuleFilter] = useState('');
  const [auditUserFilter, setAuditUserFilter] = useState('');
  const [auditSearchQuery, setAuditSearchQuery] = useState('');

  const loadAuditLogs = async (mod = auditModuleFilter, usr = auditUserFilter, search = auditSearchQuery) => {
    setAuditLoading(true);
    try {
      const res = await apiGetAuditLogs(mod, search, 200, usr);
      if (res.success && Array.isArray(res.logs)) {
        setAuditLogs(res.logs);
      }
    } catch (e) {
      console.warn('Erro ao carregar logs de auditoria:', e);
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'auditoria') {
      loadAuditLogs();
    }
  }, [isOpen, activeTab]);

  const effectiveMembers = useMemo(() => {
    return Array.isArray(members) && members.length > 0
      ? members
      : (Array.isArray(allDataToExport?.members) ? allDataToExport.members : []);
  }, [members, allDataToExport]);

  const availableCollaborators = useMemo(() => {
    const namesSet = new Set();
    effectiveMembers.forEach((m) => {
      const name = String(m?.name || '').trim();
      if (name) namesSet.add(name);
    });
    auditLogs.forEach((log) => {
      const name = String(log?.user_name || '').trim();
      if (name) namesSet.add(name);
    });
    return Array.from(namesSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [effectiveMembers, auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    return auditLogs.filter((log) => {
      if (auditUserFilter) {
        const uName = String(log.user_name || '').toLowerCase();
        const target = auditUserFilter.toLowerCase();
        if (uName !== target && !uName.includes(target)) return false;
      }
      if (auditSearchQuery) {
        const q = auditSearchQuery.toLowerCase();
        const strU = String(log.user_name || '').toLowerCase();
        const strA = String(log.action || '').toLowerCase();
        const strD = typeof log.details === 'string' ? log.details.toLowerCase() : JSON.stringify(log.details || '').toLowerCase();
        if (!strU.includes(q) && !strA.includes(q) && !strD.includes(q)) return false;
      }
      return true;
    });
  }, [auditLogs, auditUserFilter, auditSearchQuery]);

  if (!isOpen) return null;

  const autoVal = Math.max(parseBrlNumber(formData.defaultAutonomy, 10), 1);
  const gasVal = parseBrlNumber(formData.gasolinePricePerLiter, 6.45);
  const dieVal = parseBrlNumber(formData.dieselPricePerLiter, 6.89);
  const elecVal = parseBrlNumber(formData.electricPricePerKwh, 0.95);

  const AUDIT_MODULES = [
    { id: '', label: 'Todos' },
    { id: 'MISSIONS', label: 'Missões' },
    { id: 'FLEET', label: 'Frotas' },
    { id: 'TEAMS', label: 'Equipes' },
    { id: 'MEGAPRINT', label: 'Mega Print' },
    { id: 'RENTALS', label: 'Aluguéis' },
    { id: 'FINANCE', label: 'Financeiro' },
    { id: 'AUTH', label: 'Login & AUTH' },
    { id: 'BACKUP', label: 'Backup' },
    { id: 'CONFIG', label: 'Config.' },
  ];

  return (
    <div className="modal-overlay settings-overlay" onClick={onClose}>
      <div className="modal-box settings-modal-box" onClick={(e) => e.stopPropagation()}>
        {/* ---- Cabeçalho ---- */}
        <div className="settings-modal-header">
          <div className="settings-header-left">
            <div className="settings-icon-badge">
              <Sliders size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 className="settings-title">Configurações do Sistema</h2>
                <span className="settings-version-badge">v{SYSTEM_VERSION}</span>
              </div>
              <p className="settings-subtitle">
                Base operacional, empresa, listas, backup completo e auditoria • {SYSTEM_RELEASE_NAME}
              </p>
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="settings-layout">
          {/* ---- Barra Lateral de Abas ---- */}
          <nav className="settings-sidebar">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`settings-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <tab.icon size={16} />
                <span>{tab.label}</span>
                {activeTab === tab.id && <ChevronRight size={14} className="tab-arrow" />}
              </button>
            ))}
          </nav>

          {/* ---- Conteúdo da Aba ---- */}
          <div className="settings-content">
            {/* ========== ABA 1: SEDE / BASE (PRIMEIRO LUGAR) ========== */}
            {activeTab === 'sede' && (
              <div className="settings-panel">
                <SectionTitle icon={MapPin} label="Sede / Base de Saída Operacional" />
                <p style={{ fontSize: '0.8rem', opacity: 0.7, marginBottom: '0.85rem' }}>
                  Ponto de partida oficial para o cálculo automático de rotas OSRM, tempo de deslocamento e consumo de combustível das missões.
                </p>

                <div className="form-group">
                  <label>Nome da Base</label>
                  <input
                    type="text"
                    value={formData.baseName}
                    onChange={(e) => setFormData({ ...formData, baseName: e.target.value })}
                    placeholder="Ex: Sede MegaFilmes & Mega Print"
                  />
                </div>

                <div className="form-group">
                  <label>Endereço Completo</label>
                  <div className="input-with-button">
                    <input
                      type="text"
                      placeholder="Rua, número, bairro, cidade..."
                      value={formData.baseAddress}
                      onChange={(e) => setFormData({ ...formData, baseAddress: e.target.value })}
                    />
                    <button
                      type="button"
                      className="btn-search-coords"
                      onClick={handleSearchAddress}
                      disabled={isSearching}
                    >
                      <Search size={14} /> {isSearching ? 'Buscando...' : 'Buscar'}
                    </button>
                  </div>
                </div>

                {searchResults.length > 0 && (
                  <div className="search-results-dropdown">
                    {searchResults.map((item, i) => (
                      <div key={i} className="search-result-item" onClick={() => handleApplyAddress(item)}>
                        <MapPin size={13} className="pin-accent" />
                        <span className="res-text">{item.name}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="form-row">
                  <div className="form-group flex-1">
                    <label>Latitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={formData.baseLat}
                      onChange={(e) => setFormData({ ...formData, baseLat: e.target.value })}
                    />
                  </div>
                  <div className="form-group flex-1">
                    <label>Longitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={formData.baseLon}
                      onChange={(e) => setFormData({ ...formData, baseLon: e.target.value })}
                    />
                  </div>
                </div>

                <button type="button" className="btn-gps-detect" onClick={handleDetectGPS} disabled={gpsLoading}>
                  <LocateFixed size={16} />
                  {gpsLoading ? 'Detectando GPS...' : 'Usar Minha Localização Atual como Sede'}
                </button>

                <div className="settings-info-box">
                  <AlertTriangle size={14} />
                  <span>
                    Alterar as coordenadas da sede recalcula imediatamente os trajetos e custos previstos das rotas.
                  </span>
                </div>
              </div>
            )}

            {/* ========== ABA 2: EMPRESA & VISUAL ========== */}
            {activeTab === 'empresa' && (
              <div className="settings-panel">
                <SectionTitle icon={Building2} label="Dados da Empresa" />
                <div className="form-row">
                  <div className="form-group flex-1">
                    <label>Nome da Empresa / Grupo</label>
                    <input
                      type="text"
                      value={formData.companyName}
                      onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                      placeholder="Ex: MegaFilmes & Mega Print"
                    />
                  </div>
                  <div className="form-group flex-1">
                    <label>CNPJ</label>
                    <input
                      type="text"
                      value={formData.cnpj}
                      onChange={(e) => setFormData({ ...formData, cnpj: formatCnpjMask(e.target.value) })}
                      placeholder="00.000.000/0001-00"
                      maxLength={18}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Slogan / Descrição do Sistema</label>
                  <input
                    type="text"
                    value={formData.tagline}
                    onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
                    placeholder="Ex: Sistema de Agendas, Equipes e Viaturas"
                  />
                </div>

                <SectionTitle icon={Phone} label="Contato" />
                <div className="form-row">
                  <div className="form-group flex-1">
                    <label>Telefone / WhatsApp</label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: formatPhoneMask(e.target.value) })}
                      placeholder="(95) 99999-9999"
                      maxLength={15}
                    />
                  </div>
                  <div className="form-group flex-1">
                    <label>E-mail</label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value.toLowerCase().trim() })}
                      placeholder="contato@megafilmes.com.br"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Site / Redes Sociais</label>
                  <input
                    type="text"
                    value={formData.website}
                    onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                    onBlur={(e) => {
                      const val = e.target.value.trim();
                      if (val && !val.startsWith('http://') && !val.startsWith('https://')) {
                        setFormData((prev) => ({ ...prev, website: `https://${val}` }));
                      }
                    }}
                    placeholder="https://megafilmes.com.br"
                  />
                </div>

                <SectionTitle icon={Building2} label="Unidades / Empresas Cadastradas" />
                <p style={{ fontSize: '0.78rem', opacity: 0.7, marginBottom: '0.6rem' }}>
                  Empresas exibidas nos cadastros e filtros do sistema.
                </p>
                <EditableList
                  items={companies}
                  placeholder="Nova empresa... (Ex: Mega Eventos)"
                  onAdd={(v) => setCompanies((p) => (p.includes(v) ? p : [...p, v]))}
                  onRename={(old, nw) => setCompanies((p) => p.map((c) => (c === old ? nw : c)))}
                  onDelete={async (v) => {
                    if (companies.length <= 1) {
                      await alertDialog({
                        title: 'Limite Mínimo',
                        message: 'Deve haver pelo menos uma empresa cadastrada no sistema.',
                        variant: 'warning',
                      });
                      return;
                    }
                    const confirmed = await confirmDialog({
                      title: 'Excluir Empresa',
                      message: `Deseja remover a empresa "${v}"?`,
                      confirmText: 'Excluir Empresa',
                      variant: 'danger',
                    });
                    if (confirmed) {
                      setCompanies((p) => p.filter((c) => c !== v));
                    }
                  }}
                />

                <SectionTitle icon={ImagePlus} label="Logotipo do Cabeçalho" />
                <div className="logo-upload-zone" onClick={() => logoInputRef.current?.click()}>
                  {formData.logoUrl ? (
                    <div className="logo-preview-wrapper">
                      <img src={formData.logoUrl} alt="Logotipo" className="logo-preview-img" />
                      <button
                        type="button"
                        className="logo-remove-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFormData((p) => ({ ...p, logoUrl: '' }));
                        }}
                        title="Remover logotipo personalizado e voltar ao padrão"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <div className="logo-upload-placeholder">
                      <ImagePlus size={28} />
                      <span>Clique para enviar logotipo personalizado</span>
                      <small>PNG, JPG ou SVG (máx. 2 MB) — substitui o logo no menu superior</small>
                    </div>
                  )}
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleLogoUpload}
                  />
                </div>

                <SectionTitle icon={Palette} label="Cores de Destaque do Sistema" />
                <div className="form-row">
                  <div className="form-group flex-1">
                    <label>Cor Principal</label>
                    <div className="color-input-row">
                      <input
                        type="color"
                        className="color-picker"
                        value={formData.accentColor}
                        onChange={(e) => setFormData({ ...formData, accentColor: e.target.value })}
                      />
                      <input
                        type="text"
                        className="color-hex-input"
                        value={formData.accentColor}
                        onChange={(e) => setFormData({ ...formData, accentColor: e.target.value })}
                        maxLength={7}
                        placeholder="#f59e0b"
                      />
                    </div>
                  </div>

                  <div className="form-group flex-1">
                    <label>Cor Secundária</label>
                    <div className="color-input-row">
                      <input
                        type="color"
                        className="color-picker"
                        value={formData.accentColorSecondary}
                        onChange={(e) => setFormData({ ...formData, accentColorSecondary: e.target.value })}
                      />
                      <input
                        type="text"
                        className="color-hex-input"
                        value={formData.accentColorSecondary}
                        onChange={(e) => setFormData({ ...formData, accentColorSecondary: e.target.value })}
                        maxLength={7}
                        placeholder="#06b6d4"
                      />
                    </div>
                  </div>
                </div>

                <div className="settings-color-preview-row">
                  <div
                    className="color-preview-bar"
                    style={{
                      background: `linear-gradient(135deg, ${formData.accentColor} 0%, ${formData.accentColorSecondary} 100%)`,
                      flex: 1,
                    }}
                  >
                    <span>Prévia das cores aplicadas ao vivo</span>
                  </div>
                  <button
                    type="button"
                    className="btn-outline-action settings-reset-colors-btn"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        accentColor: '#f59e0b',
                        accentColorSecondary: '#06b6d4',
                      }))
                    }
                    title="Voltar para as cores padrão do sistema"
                  >
                    <RotateCcw size={13} /> Padrão
                  </button>
                </div>
              </div>
            )}

            {/* ========== ABA 3: COMBUSTÍVEL & FROTA ========== */}
            {activeTab === 'combustivel' && (
              <div className="settings-panel">
                <SectionTitle icon={Fuel} label="Tarifas de Combustível & Energia" />

                <div className="fuel-inputs-row">
                  <div className="fuel-input-col">
                    <label className="fuel-input-label">
                      <span className="fuel-label-icon">⛽</span>
                      <span className="fuel-label-text">Gasolina</span>
                      <span className="fuel-unit-badge">R$/L</span>
                    </label>
                    <div className="brl-currency-input-wrap">
                      <span className="brl-currency-prefix">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="brl-currency-input"
                        placeholder="6,45"
                        value={formData.gasolinePricePerLiter}
                        onChange={(e) => setFormData({ ...formData, gasolinePricePerLiter: e.target.value })}
                      />
                      <span className="brl-currency-suffix">/L</span>
                    </div>
                  </div>

                  <div className="fuel-input-col">
                    <label className="fuel-input-label">
                      <span className="fuel-label-icon">🛢️</span>
                      <span className="fuel-label-text">Diesel</span>
                      <span className="fuel-unit-badge">R$/L</span>
                    </label>
                    <div className="brl-currency-input-wrap">
                      <span className="brl-currency-prefix">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="brl-currency-input"
                        placeholder="6,89"
                        value={formData.dieselPricePerLiter}
                        onChange={(e) => setFormData({ ...formData, dieselPricePerLiter: e.target.value })}
                      />
                      <span className="brl-currency-suffix">/L</span>
                    </div>
                  </div>

                  <div className="fuel-input-col">
                    <label className="fuel-input-label">
                      <span className="fuel-label-icon">⚡</span>
                      <span className="fuel-label-text">Energia (EV)</span>
                      <span className="fuel-unit-badge">R$/kWh</span>
                    </label>
                    <div className="brl-currency-input-wrap is-patrimony">
                      <span className="brl-currency-prefix">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="brl-currency-input"
                        placeholder="0,95"
                        value={formData.electricPricePerKwh}
                        onChange={(e) => setFormData({ ...formData, electricPricePerKwh: e.target.value })}
                      />
                      <span className="brl-currency-suffix">/kWh</span>
                    </div>
                  </div>
                </div>

                <SectionTitle icon={Car} label="Autonomia Padrão para Novas Viaturas" />
                <div className="form-group">
                  <label>Consumo Médio Padrão (km/L)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    value={formData.defaultAutonomy}
                    onChange={(e) => setFormData({ ...formData, defaultAutonomy: e.target.value })}
                  />
                  <small className="helper-text">
                    Valor sugerido automaticamente ao cadastrar uma nova viatura e usado nas estimativas abaixo.
                  </small>
                </div>

                <div className="fuel-preview-section">
                  <div className="fuel-preview-block">
                    <div className="fuel-preview-title" style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary, #94a3b8)', marginBottom: 8 }}>
                      ⛽ Simulação Gasolina (R$ {gasVal.toFixed(2).replace('.', ',')}/L)
                    </div>
                    <div className="fuel-price-preview">
                      <div className="preview-item">
                        <span>50 km a {autoVal} km/L</span>
                        <strong>R$ {((50 / autoVal) * gasVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="preview-item">
                        <span>100 km a {autoVal} km/L</span>
                        <strong>R$ {((100 / autoVal) * gasVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="preview-item">
                        <span>Tanque 50L</span>
                        <strong>R$ {(50 * gasVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="fuel-preview-block" style={{ marginTop: 12 }}>
                    <div className="fuel-preview-title" style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary, #94a3b8)', marginBottom: 8 }}>
                      🛢️ Simulação Diesel (R$ {dieVal.toFixed(2).replace('.', ',')}/L)
                    </div>
                    <div className="fuel-price-preview">
                      <div className="preview-item">
                        <span>50 km a {autoVal} km/L</span>
                        <strong>R$ {((50 / autoVal) * dieVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="preview-item">
                        <span>100 km a {autoVal} km/L</span>
                        <strong>R$ {((100 / autoVal) * dieVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="preview-item">
                        <span>Tanque 50L</span>
                        <strong>R$ {(50 * dieVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="fuel-preview-block" style={{ marginTop: 12 }}>
                    <div className="fuel-preview-title" style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--accent-green, #10b981)', marginBottom: 8 }}>
                      ⚡ Simulação Elétrico (R$ {elecVal.toFixed(2).replace('.', ',')}/kWh)
                    </div>
                    <div className="fuel-price-preview">
                      <div className="preview-item">
                        <span>50 km a 6.5 km/kWh</span>
                        <strong>R$ {((50 / 6.5) * elecVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="preview-item">
                        <span>100 km a 6.5 km/kWh</span>
                        <strong>R$ {((100 / 6.5) * elecVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                      <div className="preview-item">
                        <span>Bateria 60 kWh</span>
                        <strong>R$ {(60 * elecVal).toFixed(2).replace('.', ',')}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========== ABA 4: FUNÇÕES & STATUS (UNIFICADA) ========== */}
            {activeTab === 'funcoes_status' && (
              <div className="settings-panel settings-unified-lists-panel">
                <div className="settings-mini-block">
                  <SectionTitle icon={Tag} label="Funções / Cargos dos Colaboradores" compact />
                  <p className="settings-mini-desc">
                    Disponíveis no cadastro de equipe e escalas de missão. Renomear atualiza os membros vinculados.
                  </p>
                  <EditableList
                    items={roles}
                    placeholder="Nova função... (Ex: Colorista, Produtor Executivo)"
                    onAdd={onAddRole}
                    onRename={onUpdateRole}
                    onDelete={async (role) => {
                      const confirmed = await confirmDialog({
                        title: 'Excluir Função',
                        message: `Tem certeza que deseja excluir a função "${role}"?`,
                        confirmText: 'Excluir Função',
                        variant: 'danger',
                      });
                      if (confirmed) onDeleteRole(role);
                    }}
                  />
                </div>

                <div className="settings-mini-block">
                  <SectionTitle icon={ListChecks} label="Status de Missão" compact />
                  <p className="settings-mini-desc">
                    Etiquetas utilizadas para acompanhamento operacional na tabela de serviço e mapa.
                  </p>
                  <EditableList
                    items={missionStatuses}
                    placeholder="Novo status... (Ex: Em Trânsito, Aguardando Cliente)"
                    onAdd={(v) => setMissionStatuses((p) => (p.includes(v) ? p : [...p, v]))}
                    onRename={(old, nw) => setMissionStatuses((p) => p.map((s) => (s === old ? nw : s)))}
                    onDelete={async (v) => {
                      if (missionStatuses.length <= 2) {
                        await alertDialog({
                          title: 'Limite Mínimo',
                          message: 'Deve haver pelo menos 2 status de missão cadastrados.',
                          variant: 'warning',
                        });
                        return;
                      }
                      setMissionStatuses((p) => p.filter((s) => s !== v));
                    }}
                  />
                </div>

                <div className="settings-mini-block">
                  <SectionTitle icon={FileText} label="Status de Edição / Pós-Produção" compact />
                  <p className="settings-mini-desc">
                    Etapas exibidas na coluna de pós-produção para controle de entrega de material.
                  </p>
                  <EditableList
                    items={editionStatuses}
                    placeholder="Novo status... (Ex: Exportando, Aprovado pelo Cliente)"
                    onAdd={(v) => setEditionStatuses((p) => (p.includes(v) ? p : [...p, v]))}
                    onRename={(old, nw) => setEditionStatuses((p) => p.map((s) => (s === old ? nw : s)))}
                    onDelete={async (v) => {
                      if (editionStatuses.length <= 2) {
                        await alertDialog({
                          title: 'Limite Mínimo',
                          message: 'Deve haver pelo menos 2 status de edição cadastrados.',
                          variant: 'warning',
                        });
                        return;
                      }
                      setEditionStatuses((p) => p.filter((s) => s !== v));
                    }}
                  />
                </div>

                <div className="settings-mini-block">
                  <SectionTitle icon={Car} label="Tipos / Categorias de Veículos" compact />
                  <p className="settings-mini-desc">
                    Categorias disponíveis para organização da frota no cadastro de viaturas.
                  </p>
                  <EditableList
                    items={vehicleTypes}
                    placeholder="Novo tipo... (Ex: Caminhonete, Moto Mensageiro)"
                    onAdd={(v) => setVehicleTypes((p) => (p.includes(v) ? p : [...p, v]))}
                    onRename={(old, nw) => setVehicleTypes((p) => p.map((t) => (t === old ? nw : t)))}
                    onDelete={async (v) => {
                      if (vehicleTypes.length <= 1) {
                        await alertDialog({
                          title: 'Limite Mínimo',
                          message: 'Deve haver pelo menos 1 categoria de viatura.',
                          variant: 'warning',
                        });
                        return;
                      }
                      setVehicleTypes((p) => p.filter((t) => t !== v));
                    }}
                  />
                </div>
              </div>
            )}

            {/* ========== ABA 5: BACKUP TOTAL & DADOS ========== */}
            {activeTab === 'backup' && (
              <div className="settings-panel">
                <div className="audit-header-top">
                  <SectionTitle icon={Database} label="Inventário Completo no Servidor (Dados + Imagens)" />
                  <button
                    type="button"
                    className="btn-outline-action audit-refresh-btn"
                    onClick={loadBackupStats}
                    disabled={backupStatsLoading}
                    title="Atualizar inventário do banco e mídias"
                  >
                    <RefreshCw size={13} className={backupStatsLoading ? 'spin-anim' : ''} />
                    <span>Atualizar</span>
                  </button>
                </div>

                <p style={{ fontSize: '0.8rem', opacity: 0.72, marginBottom: '0.85rem' }}>
                  O backup integral inclui <strong>todas as 19 tabelas do MySQL</strong> (MegaFilmes, Mega Print, locações, financeiro, usuários e configurações) e <strong>todas as imagens físicas e anexos</strong> em base64 (fotos, artes, vistorias, comprovantes, avatares e logotipo).
                </p>

                <div className="backup-stats-grid-v2">
                  <div className="backup-count-item">
                    <span className="backup-count">
                      {backupStats ? backupStats.missions : (allDataToExport?.missions?.length || 0)}
                    </span>
                    <span>Missões</span>
                  </div>
                  <div className="backup-count-item">
                    <span className="backup-count">
                      {backupStats ? backupStats.vehicles : (allDataToExport?.vehicles?.length || 0)}
                    </span>
                    <span>Viaturas</span>
                  </div>
                  <div className="backup-count-item">
                    <span className="backup-count">
                      {backupStats ? backupStats.members : (allDataToExport?.members?.length || 0)}
                    </span>
                    <span>Colaboradores</span>
                  </div>
                  <div className="backup-count-item">
                    <span className="backup-count">
                      {backupStats
                        ? (backupStats.megaprintQuotes || 0) + (backupStats.megaprintSales || 0)
                        : '—'}
                    </span>
                    <span>Orç./Vendas MP</span>
                  </div>
                  <div className="backup-count-item">
                    <span className="backup-count">
                      {backupStats ? (backupStats.rentals || 0) : '—'}
                    </span>
                    <span>Locações</span>
                  </div>
                  <div className="backup-count-item is-media">
                    <span className="backup-count">
                      {backupStats ? backupStats.totalImagesCount : '—'}
                    </span>
                    <span>
                      <ImageIcon size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                      Imagens {backupStats?.uploadedFilesBytes ? `(${formatBytesSize(backupStats.uploadedFilesBytes)})` : ''}
                    </span>
                  </div>
                </div>

                <SectionTitle icon={Download} label="Baixar Backup Total" />
                <div className="backup-actions-stack">
                  <button
                    type="button"
                    className="btn-backup-export"
                    onClick={handleExportFullJson}
                    disabled={isDownloadingJson || isDownloadingSnapshot}
                  >
                    {isDownloadingJson ? <Loader2 size={16} className="spin-anim" /> : <Download size={16} />}
                    <span>
                      {isDownloadingJson
                        ? 'Empacotando Banco de Dados & Imagens...'
                        : 'Baixar Backup Total Completo (JSON + Imagens)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="btn-backup-export btn-backup-snapshot"
                    onClick={handleExportEncryptedSnapshot}
                    disabled={isDownloadingJson || isDownloadingSnapshot}
                  >
                    {isDownloadingSnapshot ? <Loader2 size={16} className="spin-anim" /> : <Lock size={16} />}
                    <span>
                      {isDownloadingSnapshot
                        ? 'Criptografando Snapshot Oficial...'
                        : 'Baixar Snapshot Oficial Criptografado (AES-256-GCM)'}
                    </span>
                  </button>
                </div>

                <SectionTitle icon={Upload} label="Restaurar Backup Completo" />
                <p style={{ fontSize: '0.8rem', opacity: 0.7, marginBottom: '0.75rem' }}>
                  Importe um arquivo <code>.json</code> ou <code>.enc.json</code> gerado pelo GestorMF para reconstruir integralmente os dados e gravar novamente todas as imagens físicas no servidor.
                </p>
                <label
                  className={`btn-backup-import ${isRestoring ? 'is-disabled' : ''}`}
                  style={{ marginBottom: '22px' }}
                >
                  {isRestoring ? <Loader2 size={16} className="spin-anim" /> : <Upload size={16} />}
                  <span>
                    {isRestoring
                      ? ' Restaurando Tabelas e Imagens no Servidor...'
                      : ' Importar e Restaurar Backup (.json / .enc.json)'}
                  </span>
                  <input
                    type="file"
                    accept=".json,.enc.json"
                    onChange={handleImportFile}
                    disabled={isRestoring}
                    style={{ display: 'none' }}
                  />
                </label>

                <SectionTitle icon={RotateCcw} label="Limpeza do Cache Local" />
                <div className="settings-danger-zone">
                  <div className="danger-zone-text">
                    <AlertTriangle size={16} />
                    <div>
                      <strong>Limpar Armazenamento Local</strong>
                      <p>Remove apenas o cache local deste navegador (os dados do servidor MySQL permanecem intactos e recarregam ao atualizar).</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-danger-reset"
                    onClick={async () => {
                      const confirmed = await confirmDialog({
                        title: 'Limpar Cache Local do Navegador',
                        message: 'Deseja limpar os dados em cache deste dispositivo e recarregar as configurações padrão locais?',
                        confirmText: 'Sim, Limpar Cache',
                        cancelText: 'Cancelar',
                        variant: 'danger',
                      });
                      if (confirmed) {
                        onResetDemoData();
                        onClose();
                      }
                    }}
                  >
                    <RotateCcw size={14} /> Limpar Cache
                  </button>
                </div>
              </div>
            )}

            {/* ========== ABA 6: AUDITORIA ========== */}
            {activeTab === 'auditoria' && (
              <div className="settings-panel audit-panel">
                <div className="audit-header-top">
                  <SectionTitle icon={ShieldCheck} label="Trilha de Auditoria & Histórico de Alterações" />
                  <button
                    type="button"
                    className="btn-outline-action audit-refresh-btn"
                    onClick={() => loadAuditLogs(auditModuleFilter, auditUserFilter, auditSearchQuery)}
                    disabled={auditLoading}
                    title="Atualizar registros de auditoria"
                  >
                    <RefreshCw size={13} className={auditLoading ? 'spin-anim' : ''} />
                    <span>Atualizar</span>
                  </button>
                </div>

                <p className="audit-lead-text">
                  Registro imutável das ações realizadas no sistema (autenticações, missões, frotas, equipes, Mega Print, financeiro, backups e configurações).
                </p>

                <div className="audit-module-chips">
                  {AUDIT_MODULES.map((mod) => (
                    <button
                      key={mod.id || 'all'}
                      type="button"
                      className={`audit-filter-chip ${auditModuleFilter === mod.id ? 'active' : ''}`}
                      onClick={() => {
                        setAuditModuleFilter(mod.id);
                        loadAuditLogs(mod.id, auditUserFilter, auditSearchQuery);
                      }}
                    >
                      {mod.label}
                    </button>
                  ))}
                </div>

                <div className="audit-toolbar-row">
                  <div className="audit-collab-filter">
                    <User size={14} className="audit-toolbar-icon" />
                    <select
                      className="audit-collab-select"
                      value={auditUserFilter}
                      onChange={(e) => {
                        const usr = e.target.value;
                        setAuditUserFilter(usr);
                        loadAuditLogs(auditModuleFilter, usr, auditSearchQuery);
                      }}
                      title="Filtrar por Colaborador"
                    >
                      <option value="">👤 Todos os Colaboradores ({availableCollaborators.length})</option>
                      {availableCollaborators.map((name) => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="audit-search-filter">
                    <Search size={14} className="audit-toolbar-icon" />
                    <input
                      type="text"
                      className="audit-search-input"
                      placeholder="Buscar por ação, detalhe ou usuário..."
                      value={auditSearchQuery}
                      onChange={(e) => setAuditSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          loadAuditLogs(auditModuleFilter, auditUserFilter, auditSearchQuery);
                        }
                      }}
                    />
                    {auditSearchQuery && (
                      <button
                        type="button"
                        className="audit-search-clear-btn"
                        onClick={() => {
                          setAuditSearchQuery('');
                          loadAuditLogs(auditModuleFilter, auditUserFilter, '');
                        }}
                        title="Limpar busca"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <span className="audit-results-count">
                    {filteredAuditLogs.length} {filteredAuditLogs.length === 1 ? 'registro' : 'registros'}
                  </span>
                </div>

                {auditLoading ? (
                  <div className="audit-loading-state">
                    <RefreshCw size={18} className="spin-anim" />
                    <span>Carregando trilha de auditoria...</span>
                  </div>
                ) : filteredAuditLogs.length === 0 ? (
                  <div className="empty-list-notice audit-empty-state">
                    <AlertTriangle size={24} style={{ opacity: 0.6, marginBottom: 8 }} />
                    <p>Nenhum registro de auditoria encontrado com os filtros atuais.</p>
                    {(auditModuleFilter || auditUserFilter || auditSearchQuery) && (
                      <button
                        type="button"
                        className="btn-outline-action"
                        style={{ marginTop: 10, fontSize: '0.76rem' }}
                        onClick={() => {
                          setAuditModuleFilter('');
                          setAuditUserFilter('');
                          setAuditSearchQuery('');
                          loadAuditLogs('', '', '');
                        }}
                      >
                        Limpar Todos os Filtros
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="audit-table-wrap">
                    <table className="audit-table">
                      <thead>
                        <tr className="audit-thead-tr">
                          <th className="audit-th audit-col-datetime">Data / Hora</th>
                          <th className="audit-th audit-col-user">Usuário</th>
                          <th className="audit-th audit-col-module">Módulo</th>
                          <th className="audit-th audit-col-action">Ação / Detalhes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAuditLogs.map((log) => {
                          const modCode = String(log.module || '').toLowerCase();
                          return (
                            <tr key={log.id} className="audit-tr">
                              <td className="audit-td audit-col-datetime">
                                {new Date(log.created_at).toLocaleString('pt-BR')}
                              </td>
                              <td className="audit-td audit-col-user">
                                <span className="audit-user-name">{log.user_name}</span>
                              </td>
                              <td className="audit-td audit-col-module">
                                <span className={`audit-mod-badge mod-${modCode}`}>
                                  {log.module}
                                </span>
                              </td>
                              <td className="audit-td audit-col-action">
                                <span className="audit-details-text">
                                  {typeof log.details === 'string' ? log.details : JSON.stringify(log.details)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ============ ABA: APARÊNCIA DA IA (MEGA) — EXCLUSIVO ADMINISTRADOR ============ */}
            {activeTab === 'mega_ia' && isAdmin && (
              <div className="settings-pane">
                <SectionTitle icon={Bot} label="Aparência do Assistente de IA (Mega)" />
                <p className="settings-pane-desc">
                  Escolha o modelo oficial da <strong>Mega</strong> (3D ou 2D ilustrado) para todo o sistema. Apenas o administrador pode definir essa aparência — a alteração é sincronizada automaticamente para todos os colaboradores.
                </p>

                <div className="mega-preview-expr-bar">
                  <span className="mega-preview-expr-label">
                    <Sparkles size={13} /> Testar animação nos modelos:
                  </span>
                  <div className="mega-preview-expr-chips">
                    {[
                      { id: 'idle', label: 'Normal' },
                      { id: 'hello', label: 'Olá' },
                      { id: 'idea', label: 'Ideia' },
                      { id: 'love', label: 'Carinho' },
                      { id: 'party', label: 'Festa' },
                      { id: 'work', label: 'Trabalhando' },
                      { id: 'alert', label: 'Atenção!' },
                      { id: 'learn', label: 'Aprendendo' },
                    ].map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        className={`mega-chip ${megaPreviewExpr === ex.id ? 'active' : ''}`}
                        onClick={() => setMegaPreviewExpr(ex.id)}
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mega-model-grid">
                  {MEGA_AVATAR_MODELS.map((m) => {
                    const selected = (formData.megaAvatarModel || 'model1') === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`mega-model-card ${selected ? 'is-selected' : ''}`}
                        onClick={() => setFormData((prev) => ({ ...prev, megaAvatarModel: m.id }))}
                      >
                        <div className="mega-model-card-top">
                          <span className="mega-model-code">{m.code}</span>
                          <span className={`mega-model-status ${selected ? 'is-active' : ''}`}>
                            {selected ? (
                              <>
                                <Check size={12} /> Selecionado
                              </>
                            ) : (
                              m.badge
                            )}
                          </span>
                        </div>

                        <div className="mega-model-stage">
                          <MegaRobot model={m.id} expression={megaPreviewExpr} size={156} />
                        </div>

                        <div className="mega-model-info">
                          <strong>{m.name}</strong>
                          <p>{m.description}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="settings-info-banner">
                  <ShieldCheck size={15} />
                  <span>
                    Clique em <strong>Salvar Configurações</strong> abaixo para aplicar o modelo escolhido em tempo real para todos os usuários do MegaGestão.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ---- Rodapé Global ---- */}
        <div className="settings-footer">
          <span className="settings-footer-hint">
            As alterações são aplicadas em tempo real e sincronizadas com o servidor MySQL.
          </span>
          <div className="settings-footer-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Fechar
            </button>
            <button
              type="button"
              className={`btn-primary ${saveSuccess ? 'btn-success-pulse' : ''}`}
              onClick={handleSave}
            >
              {saveSuccess ? (
                <>
                  <Check size={15} /> Salvo!
                </>
              ) : (
                <>
                  <Save size={15} /> Salvar Configurações
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
