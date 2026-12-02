import React, { useState, useMemo } from 'react';
import {
  Shield,
  Briefcase,
  User,
  Check,
  X,
  Lock,
  Sparkles,
  Sliders,
  Car,
  Users,
  CalendarCheck,
  Printer,
  Trophy,
  BarChart3,
  Film,
  DollarSign
} from 'lucide-react';
import { ROLES, ROLE_CONFIG, normalizeRole } from '../utils/auth';

export default function PermissionsModal({
  isOpen,
  onClose,
  currentRole,
  isMegaPrintMember = false,
  isMegaPrintOnly = false
}) {
  const activeRole = normalizeRole(currentRole);

  // Para colaboradores exclusivos da Mega Print, mostra nativamente a matriz da Mega Print.
  // Para Admin e Gestor, permite alternar entre "Sistema Global (Completo)" e "Unidade Mega Print".
  const [scopeTab, setScopeTab] = useState(() => (isMegaPrintOnly ? 'megaprint' : 'global'));
  const effectiveScope = isMegaPrintOnly ? 'megaprint' : scopeTab;

  const megaPrintMatrix = useMemo(
    () => [
      {
        category: 'Fila de Produção, Artes & Catálogo Mega Print',
        icon: Printer,
        badgeColor: '#00AEEF',
        items: [
          {
            label: 'Acessar Fila de Produção (Kanban, Cards e Tabela)',
            admin: true,
            manager: true,
            user: true,
            desc: 'Menu principal nativo com acompanhamento de ordens de serviço, prazos e metragem (m²)'
          },
          {
            label: 'Anexar Artes Finais, Links & Observações de Impressão',
            admin: true,
            manager: true,
            user: true,
            desc: 'Inclusão de imagem, link de arquivo e instruções técnicas em cada pedido'
          },
          {
            label: 'Avançar Estágios da Esteira (Arte → Máquina → Acabamento → Entregue)',
            admin: true,
            manager: true,
            user: true,
            desc: 'Movimentação completa do fluxo produtivo e confirmação de entrega ao cliente'
          },
          {
            label: 'Cadastrar e Editar Produtos, Materiais e Serviços',
            admin: true,
            manager: true,
            user: true,
            desc: 'Gestão completa do catálogo (m², unidade, acabamentos e precificação)'
          },
          {
            label: 'Retornar Ordem Entregue para Retrabalho',
            admin: true,
            manager: true,
            user: true,
            desc: 'Reabertura de OS finalizada para nova impressão ou ajuste técnico'
          },
          {
            label: 'Excluir Registros de Serviços ou Produtos Entregues',
            admin: true,
            manager: false,
            user: false,
            desc: 'Exclusivo para Administradores: remoção definitiva de registros já concluídos e entregues'
          }
        ]
      },
      {
        category: 'Orçamentos, Propostas PDF, Vendas & Clientes',
        icon: BarChart3,
        badgeColor: '#f97316',
        items: [
          {
            label: 'Criar, Editar e Clonar Orçamentos Comerciais',
            admin: true,
            manager: true,
            user: true,
            desc: 'Cálculo automático por m²/unidade, descontos e cadastro rápido de novos itens'
          },
          {
            label: 'Emitir Propostas Oficiais em PDF & Aprovar Vendas',
            admin: true,
            manager: true,
            user: true,
            desc: 'Geração de proposta timbrada e conversão imediata em Ordem de Produção'
          },
          {
            label: 'Cadastrar e Consultar Base de Clientes & Histórico',
            admin: true,
            manager: true,
            user: true,
            desc: 'Acesso completo aos dados comerciais e histórico de pedidos de cada cliente'
          }
        ]
      },
      {
        category: 'Relatórios Gerenciais (BI) & Governança',
        icon: Shield,
        badgeColor: '#EC008C',
        items: [
          {
            label: 'Acessar Aba "Relatórios (BI)" — Indicadores, Caixa e DRE',
            admin: true,
            manager: true,
            user: false,
            desc: 'Painel gerencial de faturamento, margens e relatórios estratégicos restrito a Gestores e Administradores'
          },
          {
            label: 'Visualizar Ranking da Equipe Mega Print & Central ADM',
            admin: true,
            manager: false,
            user: false,
            desc: 'Exclusivo para Administradores: ranking comparativo entre colaboradores, aprovações e folha'
          }
        ]
      },
      {
        category: 'Meu Espaço CMYK, Financeiro & Isolamento de Unidade',
        icon: Trophy,
        badgeColor: '#10b981',
        items: [
          {
            label: 'Meu Espaço Mega Print (Gamificação CMYK Independente)',
            admin: true,
            manager: true,
            user: true,
            desc: '10 Patentes Gráficas, 12 Especialidades, 16 Troféus, Desafios da Gráfica e histórico individual de XP'
          },
          {
            label: 'Dados Financeiros Individuais (Horas Extras, Diárias & Vales)',
            admin: true,
            manager: true,
            user: true,
            desc: 'Fechamento mensal, extrato financeiro transparente, comprovantes de vales e emissão oficial'
          },
          {
            label: 'Cadastrar e Gerenciar Chave PIX Pessoal',
            admin: true,
            manager: true,
            user: true,
            desc: 'Cadastro e atualização direta da chave PIX para recebimentos mensais'
          },
          {
            label: 'Acesso a Missões MegaFilmes, Mapa & Frotas, Tabela de Serviço e Viaturas',
            admin: true,
            manager: true,
            user: false,
            desc: 'Bloqueado nativamente para colaboradores Mega Print — foco exclusivo na unidade gráfica'
          }
        ]
      }
    ],
    []
  );

  const globalMatrix = useMemo(
    () => [
      {
        category: 'Módulo Mega Print — Comercial, Produção & BI',
        icon: Printer,
        badgeColor: '#00AEEF',
        items: [
          {
            label: 'Acessar Módulo Mega Print (Fila, Orçamentos, Vendas, Produtos & Clientes)',
            admin: true,
            manager: true,
            user: Boolean(isMegaPrintMember),
            userBadgeText: isMegaPrintMember ? 'Permitido (Mega Print)' : 'Somente Mega Print',
            desc: 'Operação comercial e de produção gráfica completa (liberada para equipe Mega Print, Gestores e Admins)'
          },
          {
            label: 'Acessar Aba "Relatórios (BI)" da Mega Print',
            admin: true,
            manager: true,
            user: false,
            desc: 'Gráficos de faturamento, fluxo de caixa e DRE — restrito a Gestores e Administradores'
          },
          {
            label: 'Excluir Registros de Serviços ou Produtos Entregues',
            admin: true,
            manager: false,
            user: false,
            desc: 'Apenas Administradores podem excluir permanentemente OS marcadas como "Entregue"'
          }
        ]
      },
      {
        category: 'Gamificação Independente, Meu Espaço & Financeiro',
        icon: DollarSign,
        badgeColor: '#10b981',
        items: [
          {
            label: 'Meu Espaço Individual (MegaFilmes Audiovisual ou Mega Print CMYK)',
            admin: true,
            manager: true,
            user: true,
            desc: 'Cada unidade possui sistema de gamificação 100% próprio (patentes, trilhas, conquistas e extrato XP)'
          },
          {
            label: 'Consultar Dados Financeiros Pessoais (Horas Extras, Diárias, Vales & PIX)',
            admin: true,
            manager: true,
            user: true,
            desc: 'Acesso transparente ao saldo do mês, adiantamentos/vales com comprovantes e chave PIX'
          },
          {
            label: 'Alternar os 2 Sistemas de Gamificação (MegaFilmes ↔ Mega Print) em Inteligência & Ranking',
            admin: true,
            manager: false,
            user: false,
            desc: 'Exclusivo para Administradores na Central ADM — pódio e ranking comparativo das duas empresas'
          },
          {
            label: 'Central ADM: Aprovar Pós-Produção, Horas Extras, Lançar Vales & Fechamento',
            admin: true,
            manager: false,
            user: false,
            desc: 'Aprovação financeira, quitação de folha mensal e gestão de vales na Central Administrativa'
          }
        ]
      },
      {
        category: 'Configurações Mestres & Sistema',
        icon: Sliders,
        badgeColor: '#8b5cf6',
        items: [
          {
            label: 'Configurar Coordenadas e Endereço da Base Sede',
            admin: true,
            manager: false,
            user: false,
            desc: 'Alteração do ponto zero para cálculos de rotas e quilometragem'
          },
          {
            label: 'Preço Base do Combustível por Litro (Gasolina/Diesel)',
            admin: true,
            manager: false,
            user: false,
            desc: 'Tarifação global aplicada em todas as estimativas automáticas'
          },
          {
            label: 'Backup, Restauração de Dados e Logs de Auditoria',
            admin: true,
            manager: false,
            user: false,
            desc: 'Exportação e reinicialização completa do banco de dados'
          }
        ]
      },
      {
        category: 'Gestão de Frotas, Abastecimento & Combustível (MegaFilmes)',
        icon: Car,
        badgeColor: '#0ea5e9',
        items: [
          {
            label: 'Visualizar Aba e Módulo "Viaturas & Combustível"',
            admin: true,
            manager: true,
            user: false,
            desc: 'Exibição da aba no menu principal e acesso ao painel de frotas'
          },
          {
            label: 'Lançar Abastecimentos, Calibragem de Tanque & Correção de Odômetro (KM)',
            admin: true,
            manager: true,
            user: false,
            desc: 'Registro de cupom fiscal, litros abastecidos, telemetria e manutenção da frota'
          },
          {
            label: 'Cadastrar, Editar e Excluir Viaturas da Frota',
            admin: true,
            manager: false,
            user: false,
            desc: 'Gerenciamento completo do inventário de veículos (exclusão exclusiva de Admin)'
          }
        ]
      },
      {
        category: 'Gestão de Equipes (Selos por Empresa) & Aluguéis',
        icon: Users,
        badgeColor: '#f59e0b',
        items: [
          {
            label: 'Visualizar Aba "Equipes" com Identidade MegaFilmes / Mega Print',
            admin: true,
            manager: true,
            user: false,
            desc: 'Consulta de colaboradores com tarja destacada por empresa, filtro rápido e funções'
          },
          {
            label: 'Cadastrar Membros, Vincular Empresa, Funções & Permissões RBAC',
            admin: true,
            manager: true,
            user: false,
            desc: 'Configuração de empresa (MegaFilmes ou Mega Print), CNH e acesso ao sistema'
          },
          {
            label: 'Gerenciar Módulo de "Aluguéis & Equipamentos"',
            admin: true,
            manager: true,
            user: false,
            desc: 'Controle de contratos, locações e devoluções de equipamentos audiovisuais'
          }
        ]
      },
      {
        category: 'Mapa, Tabela de Serviço & Gestão de Missões (MegaFilmes)',
        icon: CalendarCheck,
        badgeColor: '#22d3ee',
        items: [
          {
            label: 'Acessar "Mapa & Frotas" e "Tabela de Serviço"',
            admin: true,
            manager: true,
            user: !isMegaPrintOnly,
            userBadgeText: isMegaPrintOnly ? 'Bloqueado (Mega Print)' : 'Permitido',
            desc: 'Visão de escalas e rotas de campo (oculta automaticamente para colaboradores Mega Print)'
          },
          {
            label: 'Criar, Editar e Excluir Missões e Rotas no Mapa',
            admin: true,
            manager: true,
            user: false,
            desc: 'Seleção de cliente, viatura, motorista e escala de equipe de campo'
          },
          {
            label: 'Atualizar Status de Missão em Andamento & Entregar Pós-Produção',
            admin: true,
            manager: true,
            user: !isMegaPrintOnly,
            userBadgeText: isMegaPrintOnly ? 'Bloqueado (Mega Print)' : 'Permitido',
            desc: 'Operadores MegaFilmes registram saída, execução, horas extras e entrega de edição'
          }
        ]
      }
    ],
    [isMegaPrintMember, isMegaPrintOnly]
  );

  if (!isOpen) return null;

  const activeMatrix = effectiveScope === 'megaprint' ? megaPrintMatrix : globalMatrix;
  const allItems = activeMatrix.flatMap((s) => s.items);
  const totalCount = allItems.length;
  const allowedCount = allItems.filter((item) => {
    if (activeRole === ROLES.ADMIN) return item.admin;
    if (activeRole === ROLES.MANAGER) return item.manager;
    return item.user;
  }).length;

  const roleLabel = ROLE_CONFIG[activeRole]?.label || 'Usuário';
  const showQuickSwitcher = activeRole === ROLES.ADMIN || activeRole === ROLES.MANAGER;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className={`modal-container permissions-modal-dialog ${effectiveScope === 'megaprint' ? 'is-megaprint-rbac' : 'is-global-rbac'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho Moderno do Modal */}
        <div className="modal-header perm-modal-header">
          <div className="modal-title-group">
            <div className={`perm-header-icon-box ${effectiveScope === 'megaprint' ? 'is-print-icon' : ''}`}>
              {effectiveScope === 'megaprint' ? <Printer size={24} /> : <Shield size={24} />}
            </div>
            <div>
              <div className="perm-header-top-row">
                <h2>Matriz de Permissões e Níveis de Acesso</h2>
                <span className="perm-version-chip">RBAC v6.0</span>
                {effectiveScope === 'megaprint' && (
                  <span className="perm-unit-chip">Mega Print CMYK</span>
                )}
              </div>
              <p>
                {effectiveScope === 'megaprint'
                  ? 'Privilégios atualizados do módulo Mega Print entre Administrador, Gestor e Colaborador'
                  : 'Compare os privilégios completos entre Administrador, Gestor e Usuário nas unidades MegaFilmes e Mega Print'}
              </p>
            </div>
          </div>
          <button className="btn-close-modal perm-btn-close" onClick={onClose} title="Fechar Janela">
            ✕
          </button>
        </div>

        <div className="modal-body permissions-modal-body">
          {/* Alternador de Contexto para Gestor / Admin */}
          {showQuickSwitcher && (
            <div className="perm-scope-switcher-row">
              <span className="perm-scope-label">Visualizar matriz de acesso:</span>
              <div className="perm-scope-pills">
                <button
                  type="button"
                  className={`perm-scope-btn ${effectiveScope === 'global' ? 'is-active' : ''}`}
                  onClick={() => setScopeTab('global')}
                >
                  <Film size={14} />
                  <span>Sistema Completo (Global)</span>
                </button>
                <button
                  type="button"
                  className={`perm-scope-btn is-print ${effectiveScope === 'megaprint' ? 'is-active' : ''}`}
                  onClick={() => setScopeTab('megaprint')}
                >
                  <Printer size={14} />
                  <span>Unidade Mega Print</span>
                </button>
              </div>
            </div>
          )}

          {/* Banner Executivo de Nível Atual */}
          <div className={`current-role-banner banner-role-${activeRole}`}>
            <div className="crb-left">
              <div className="crb-indicator-pulse"></div>
              <div className="crb-text">
                <span className="crb-eyebrow">
                  SEU NÍVEL ATUAL {isMegaPrintOnly ? 'NA MEGA PRINT' : 'NO SISTEMA'}
                </span>
                <strong className="crb-role-title">
                  {isMegaPrintOnly && activeRole === ROLES.USER ? 'Colaborador Mega Print (Usuário)' : roleLabel}
                  <span className="crb-score-badge">
                    {allowedCount} de {totalCount} recursos liberados
                  </span>
                </strong>
              </div>
            </div>
            <div className="crb-right-hint">
              <Sparkles size={14} />
              <span>Sua coluna está destacada em tempo real na tabela</span>
            </div>
          </div>

          {/* Tabela de Níveis e Permissões */}
          <div className="perm-table-container">
            <table className="perm-table">
              <thead>
                <tr>
                  <th className="th-feature">
                    <span className="th-feature-title">Funcionalidade / Módulo do Sistema</span>
                    <span className="th-feature-sub">Recursos atualizados por área operacional</span>
                  </th>

                  <th className={`th-role col-admin ${activeRole === ROLES.ADMIN ? 'is-active-col' : ''}`}>
                    <div className="th-role-card">
                      <div className="th-role-icon-box icon-admin">
                        <Shield size={16} />
                      </div>
                      <div className="th-role-text">
                        <span className="th-role-name">Administrador</span>
                        <span className="th-role-desc">Acesso Root Total</span>
                      </div>
                      {activeRole === ROLES.ADMIN && (
                        <span className="role-active-badge">SEU NÍVEL</span>
                      )}
                    </div>
                  </th>

                  <th className={`th-role col-manager ${activeRole === ROLES.MANAGER ? 'is-active-col' : ''}`}>
                    <div className="th-role-card">
                      <div className="th-role-icon-box icon-manager">
                        <Briefcase size={16} />
                      </div>
                      <div className="th-role-text">
                        <span className="th-role-name">Gestor</span>
                        <span className="th-role-desc">
                          {effectiveScope === 'megaprint' ? 'Operação & BI' : 'Frotas, Pautas & BI'}
                        </span>
                      </div>
                      {activeRole === ROLES.MANAGER && (
                        <span className="role-active-badge">SEU NÍVEL</span>
                      )}
                    </div>
                  </th>

                  <th className={`th-role col-user ${activeRole === ROLES.USER ? 'is-active-col' : ''}`}>
                    <div className="th-role-card">
                      <div className="th-role-icon-box icon-user">
                        <User size={16} />
                      </div>
                      <div className="th-role-text">
                        <span className="th-role-name">Usuário</span>
                        <span className="th-role-desc">
                          {effectiveScope === 'megaprint' || isMegaPrintOnly
                            ? 'Colaborador Mega Print'
                            : 'Colaborador'}
                        </span>
                      </div>
                      {activeRole === ROLES.USER && (
                        <span className="role-active-badge">SEU NÍVEL</span>
                      )}
                    </div>
                  </th>
                </tr>
              </thead>

              <tbody>
                {activeMatrix.map((section, sIdx) => {
                  const SectionIcon = section.icon;
                  return (
                    <React.Fragment key={sIdx}>
                      <tr className="tr-category">
                        <td colSpan={4}>
                          <div className="category-header-wrap">
                            <span className="cat-icon-chip" style={{ color: section.badgeColor }}>
                              <SectionIcon size={14} />
                            </span>
                            <span className="cat-title-text">{section.category}</span>
                            <span className="cat-count-pill">{section.items.length} itens</span>
                          </div>
                        </td>
                      </tr>
                      {section.items.map((item, iIdx) => (
                        <tr key={iIdx} className="tr-item">
                          <td className="td-feature">
                            <div className="td-feature-content">
                              <strong className="feature-label">{item.label}</strong>
                              <span className="feature-desc">{item.desc}</span>
                            </div>
                          </td>

                          <td className={`td-status col-admin ${activeRole === ROLES.ADMIN ? 'is-active-col' : ''}`}>
                            {item.admin ? (
                              <span className="badge-perm-yes">
                                <Check size={13} strokeWidth={2.8} /> Permitido
                              </span>
                            ) : (
                              <span className="badge-perm-no">
                                <X size={13} strokeWidth={2.5} /> Bloqueado
                              </span>
                            )}
                          </td>

                          <td className={`td-status col-manager ${activeRole === ROLES.MANAGER ? 'is-active-col' : ''}`}>
                            {item.manager ? (
                              <span className="badge-perm-yes">
                                <Check size={13} strokeWidth={2.8} /> Permitido
                              </span>
                            ) : (
                              <span className="badge-perm-no">
                                <X size={13} strokeWidth={2.5} /> Bloqueado
                              </span>
                            )}
                          </td>

                          <td className={`td-status col-user ${activeRole === ROLES.USER ? 'is-active-col' : ''}`}>
                            {item.user ? (
                              <span className="badge-perm-yes">
                                <Check size={13} strokeWidth={2.8} /> {item.userBadgeText || 'Permitido'}
                              </span>
                            ) : (
                              <span className="badge-perm-no">
                                <X size={13} strokeWidth={2.5} /> {item.userBadgeText || 'Bloqueado'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Rodapé Executivo */}
        <div className="modal-footer perm-modal-footer">
          <div className="perm-footer-info">
            <Lock size={15} className="lock-icon" />
            <span>
              Políticas de governança RBAC v6.0 aplicadas por nível de acesso e unidade (MegaFilmes &amp; Mega Print).
            </span>
          </div>
          <button type="button" className="btn-primary perm-btn-done" onClick={onClose}>
            Entendido e Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
