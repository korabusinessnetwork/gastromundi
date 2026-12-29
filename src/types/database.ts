// Gerado por `npm run tipos:banco` a partir do schema de produção. Não edite à mão:
// rode o comando de novo depois de aplicar migration.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      addons: {
        Row: {
          codigo: string
          descricao: string | null
          nome: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          descricao?: string | null
          nome: string
        }
        Update: {
          codigo?: string
          descricao?: string | null
          nome?: string
        }
        Relationships: []
      }
      assinatura_clientes: {
        Row: {
          cliente_id: string
          criado_em: string
          provedor: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          criado_em?: string
          provedor: string
          tenant_id: string
        }
        Update: {
          cliente_id?: string
          criado_em?: string
          provedor?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assinatura_clientes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      assinatura_cobrancas: {
        Row: {
          assinatura_id: string | null
          atualizado_em: string
          cobranca_id: string | null
          criado_em: string
          criado_por: string | null
          forma: string
          id: string
          meses: number
          provedor: string
          recorrente: boolean
          situacao: string
          tenant_id: string
          url_pagamento: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          assinatura_id?: string | null
          atualizado_em?: string
          cobranca_id?: string | null
          criado_em?: string
          criado_por?: string | null
          forma: string
          id?: string
          meses: number
          provedor: string
          recorrente?: boolean
          situacao?: string
          tenant_id: string
          url_pagamento?: string | null
          valor: number
        }
        Update: {
          assinatura_id?: string | null
          atualizado_em?: string
          cobranca_id?: string | null
          criado_em?: string
          criado_por?: string | null
          forma?: string
          id?: string
          meses?: number
          provedor?: string
          recorrente?: boolean
          situacao?: string
          tenant_id?: string
          url_pagamento?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "assinatura_cobrancas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      assinatura_creditos: {
        Row: {
          creditado_em: string
          dias: number | null
          estornado_em: string | null
          meses: number
          pagamento_id: string
          provedor: string
          tenant_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          creditado_em?: string
          dias?: number | null
          estornado_em?: string | null
          meses: number
          pagamento_id: string
          provedor: string
          tenant_id: string
          valor: number
        }
        Update: {
          creditado_em?: string
          dias?: number | null
          estornado_em?: string | null
          meses?: number
          pagamento_id?: string
          provedor?: string
          tenant_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "assinatura_creditos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      assinaturas: {
        Row: {
          carencia_dias: number
          ciclo_dias: number
          criado_em: string
          data_inicio: string
          data_vencimento: string
          isencao_motivo: string | null
          isento_ate: string | null
          status: string
          tenant_id: string
          ultima_renovacao: string | null
          valor_mensal: number
        }
        ComputedFields: never
        Insert: {
          carencia_dias?: number
          ciclo_dias?: number
          criado_em?: string
          data_inicio?: string
          data_vencimento: string
          isencao_motivo?: string | null
          isento_ate?: string | null
          status?: string
          tenant_id: string
          ultima_renovacao?: string | null
          valor_mensal?: number
        }
        Update: {
          carencia_dias?: number
          ciclo_dias?: number
          criado_em?: string
          data_inicio?: string
          data_vencimento?: string
          isencao_motivo?: string | null
          isento_ate?: string | null
          status?: string
          tenant_id?: string
          ultima_renovacao?: string | null
          valor_mensal?: number
        }
        Relationships: [
          {
            foreignKeyName: "assinaturas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      assinaturas_pagamentos: {
        Row: {
          competencia: string
          confirmado_em: string
          confirmado_por: string | null
          dias_adicionados: number | null
          estornado_em: string | null
          estornado_por: string | null
          estorno_motivo: string | null
          id: string
          metodo: string | null
          pagamento_gateway: string | null
          tenant_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          competencia: string
          confirmado_em?: string
          confirmado_por?: string | null
          dias_adicionados?: number | null
          estornado_em?: string | null
          estornado_por?: string | null
          estorno_motivo?: string | null
          id?: string
          metodo?: string | null
          pagamento_gateway?: string | null
          tenant_id: string
          valor: number
        }
        Update: {
          competencia?: string
          confirmado_em?: string
          confirmado_por?: string | null
          dias_adicionados?: number | null
          estornado_em?: string | null
          estornado_por?: string | null
          estorno_motivo?: string | null
          id?: string
          metodo?: string | null
          pagamento_gateway?: string | null
          tenant_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "assinaturas_pagamentos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      autorizacoes_desconto: {
        Row: {
          autorizado_em: string
          autorizado_por: string
          base: number | null
          id: number
          modo: string
          solicitado_por: string
          tenant_id: string
          valor: number
          venda_id: string
        }
        ComputedFields: never
        Insert: {
          autorizado_em?: string
          autorizado_por: string
          base?: number | null
          id?: number
          modo: string
          solicitado_por: string
          tenant_id: string
          valor: number
          venda_id: string
        }
        Update: {
          autorizado_em?: string
          autorizado_por?: string
          base?: number | null
          id?: number
          modo?: string
          solicitado_por?: string
          tenant_id?: string
          valor?: number
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "autorizacoes_desconto_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastros_self_service: {
        Row: {
          admin_username: string | null
          auth_id: string
          cobranca_id: string | null
          concluido_em: string | null
          created_at: string
          documento: string | null
          email: string
          endereco_final: string | null
          estabelecimento_nome: string
          id: string
          meses: number
          plano_codigo: string
          provedor: string | null
          responsavel_nome: string
          situacao: string
          slug_desejado: string
          tenant_id: string | null
          updated_at: string
          valor_cobrado: number | null
          valor_mensal: number
        }
        ComputedFields: never
        Insert: {
          admin_username?: string | null
          auth_id: string
          cobranca_id?: string | null
          concluido_em?: string | null
          created_at?: string
          documento?: string | null
          email: string
          endereco_final?: string | null
          estabelecimento_nome: string
          id?: string
          meses?: number
          plano_codigo: string
          provedor?: string | null
          responsavel_nome: string
          situacao?: string
          slug_desejado: string
          tenant_id?: string | null
          updated_at?: string
          valor_cobrado?: number | null
          valor_mensal: number
        }
        Update: {
          admin_username?: string | null
          auth_id?: string
          cobranca_id?: string | null
          concluido_em?: string | null
          created_at?: string
          documento?: string | null
          email?: string
          endereco_final?: string | null
          estabelecimento_nome?: string
          id?: string
          meses?: number
          plano_codigo?: string
          provedor?: string | null
          responsavel_nome?: string
          situacao?: string
          slug_desejado?: string
          tenant_id?: string | null
          updated_at?: string
          valor_cobrado?: number | null
          valor_mensal?: number
        }
        Relationships: [
          {
            foreignKeyName: "cadastros_self_service_plano_codigo_fkey"
            columns: ["plano_codigo"]
            isOneToOne: false
            referencedRelation: "planos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "cadastros_self_service_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      caixa_movimentos: {
        Row: {
          autor: string
          autorizado_por: string | null
          created_at: string
          id: string
          motivo: string
          sessao_aberta_em: string | null
          tenant_id: string
          tipo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          autor: string
          autorizado_por?: string | null
          created_at?: string
          id?: string
          motivo: string
          sessao_aberta_em?: string | null
          tenant_id?: string
          tipo: string
          valor: number
        }
        Update: {
          autor?: string
          autorizado_por?: string | null
          created_at?: string
          id?: string
          motivo?: string
          sessao_aberta_em?: string | null
          tenant_id?: string
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "caixa_movimentos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      categoria_grupo: {
        Row: {
          category: string
          grupo_id: number
          tenant_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          grupo_id: number
          tenant_id?: string
          updated_at?: string | null
        }
        Update: {
          category?: string
          grupo_id?: number
          tenant_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "categoria_grupo_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "grupos_categoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categoria_grupo_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      categorias_roteamento: {
        Row: {
          categoria: string
          id: string
          local_impressao_id: string | null
          tenant_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          categoria: string
          id?: string
          local_impressao_id?: string | null
          tenant_id?: string
          updated_at?: string | null
        }
        Update: {
          categoria?: string
          id?: string
          local_impressao_id?: string | null
          tenant_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "categorias_roteamento_local_impressao_id_fkey"
            columns: ["local_impressao_id"]
            isOneToOne: false
            referencedRelation: "locais_impressao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categorias_roteamento_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      chamados_da_mesa: {
        Row: {
          atendido_em: string | null
          atendido_por: string | null
          atendido_por_id: number | null
          chamado_em: string
          comandas: Json | null
          esperando_desde: string
          id: string
          mesa: string
          motivo: string
          tenant_id: string
          vez: number
        }
        ComputedFields: never
        Insert: {
          atendido_em?: string | null
          atendido_por?: string | null
          atendido_por_id?: number | null
          chamado_em?: string
          comandas?: Json | null
          esperando_desde?: string
          id?: string
          mesa: string
          motivo: string
          tenant_id?: string
          vez?: number
        }
        Update: {
          atendido_em?: string | null
          atendido_por?: string | null
          atendido_por_id?: number | null
          chamado_em?: string
          comandas?: Json | null
          esperando_desde?: string
          id?: string
          mesa?: string
          motivo?: string
          tenant_id?: string
          vez?: number
        }
        Relationships: [
          {
            foreignKeyName: "chamados_da_mesa_mesa_fkey"
            columns: ["tenant_id", "mesa"]
            isOneToOne: false
            referencedRelation: "mesas"
            referencedColumns: ["tenant_id", "numero"]
          },
          {
            foreignKeyName: "chamados_da_mesa_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      chave_pix: {
        Row: {
          atualizada_em: string
          chave: string
          cidade: string
          nome: string
          tenant_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          atualizada_em?: string
          chave: string
          cidade: string
          nome: string
          tenant_id: string
          tipo: string
        }
        Update: {
          atualizada_em?: string
          chave?: string
          cidade?: string
          nome?: string
          tenant_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "chave_pix_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      chave_pix_trocas: {
        Row: {
          acao: string
          chave: string | null
          chave_antes: string | null
          cidade: string | null
          cidade_antes: string | null
          id: number
          nome: string | null
          nome_antes: string | null
          quando: string
          quem: string
          quem_auth: string | null
          quem_nome: string
          tenant_id: string
          tipo: string | null
          tipo_antes: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          chave?: string | null
          chave_antes?: string | null
          cidade?: string | null
          cidade_antes?: string | null
          id?: never
          nome?: string | null
          nome_antes?: string | null
          quando?: string
          quem: string
          quem_auth?: string | null
          quem_nome: string
          tenant_id: string
          tipo?: string | null
          tipo_antes?: string | null
        }
        Update: {
          acao?: string
          chave?: string | null
          chave_antes?: string | null
          cidade?: string | null
          cidade_antes?: string | null
          id?: never
          nome?: string | null
          nome_antes?: string | null
          quando?: string
          quem?: string
          quem_auth?: string | null
          quem_nome?: string
          tenant_id?: string
          tipo?: string | null
          tipo_antes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chave_pix_trocas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          anonimizado: boolean
          created_at: string
          criado_por: string | null
          data_nascimento: string | null
          documento: string | null
          documento_tipo: string | null
          endereco: string | null
          id: string
          nome: string
          observacoes: string | null
          telefone: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anonimizado?: boolean
          created_at?: string
          criado_por?: string | null
          data_nascimento?: string | null
          documento?: string | null
          documento_tipo?: string | null
          endereco?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          telefone?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          anonimizado?: boolean
          created_at?: string
          criado_por?: string | null
          data_nascimento?: string | null
          documento?: string | null
          documento_tipo?: string | null
          endereco?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          telefone?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clientes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      comandas_arquivadas: {
        Row: {
          arquivada_em: string
          autorizada_por: string | null
          cancelada_em: string | null
          cancelada_por: string | null
          comanda: string | null
          criada_em: string | null
          dados: NonNullable<Json>
          garcom: string | null
          id: string
          mesa: string | null
          motivo_cancelamento: string | null
          tenant_id: string
          total: number | null
        }
        ComputedFields: never
        Insert: {
          arquivada_em?: string
          autorizada_por?: string | null
          cancelada_em?: string | null
          cancelada_por?: string | null
          comanda?: string | null
          criada_em?: string | null
          dados: NonNullable<Json>
          garcom?: string | null
          id: string
          mesa?: string | null
          motivo_cancelamento?: string | null
          tenant_id: string
          total?: number | null
        }
        Update: {
          arquivada_em?: string
          autorizada_por?: string | null
          cancelada_em?: string | null
          cancelada_por?: string | null
          comanda?: string | null
          criada_em?: string | null
          dados?: NonNullable<Json>
          garcom?: string | null
          id?: string
          mesa?: string | null
          motivo_cancelamento?: string | null
          tenant_id?: string
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "comandas_arquivadas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      combo_produtos: {
        Row: {
          combo_id: string
          created_at: string
          id: string
          preco_customizado: number | null
          produto_id: number
          quantidade: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          combo_id: string
          created_at?: string
          id?: string
          preco_customizado?: number | null
          produto_id: number
          quantidade?: number
          tenant_id?: string
        }
        Update: {
          combo_id?: string
          created_at?: string
          id?: string
          preco_customizado?: number | null
          produto_id?: number
          quantidade?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "combo_produtos_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combo_produtos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combo_produtos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      combo_subprodutos: {
        Row: {
          combo_id: string
          created_at: string
          id: string
          preco_customizado: number | null
          quantidade: number
          subproduto_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          combo_id: string
          created_at?: string
          id?: string
          preco_customizado?: number | null
          quantidade?: number
          subproduto_id: string
          tenant_id?: string
        }
        Update: {
          combo_id?: string
          created_at?: string
          id?: string
          preco_customizado?: number | null
          quantidade?: number
          subproduto_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "combo_subprodutos_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combo_subprodutos_subproduto_id_fkey"
            columns: ["subproduto_id"]
            isOneToOne: false
            referencedRelation: "subprodutos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combo_subprodutos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      combos: {
        Row: {
          ativo: boolean
          created_at: string
          descricao: string | null
          disponivel_delivery: boolean
          foto_url: string | null
          id: string
          item_principal_id: number | null
          modo: string
          nome: string
          preco_total: number | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          disponivel_delivery?: boolean
          foto_url?: string | null
          id?: string
          item_principal_id?: number | null
          modo?: string
          nome: string
          preco_total?: number | null
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          disponivel_delivery?: boolean
          foto_url?: string | null
          id?: string
          item_principal_id?: number | null
          modo?: string
          nome?: string
          preco_total?: number | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "combos_item_principal_id_fkey"
            columns: ["item_principal_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      complementos: {
        Row: {
          disponivel: boolean
          grupo_id: string
          id: string
          nome: string
          ordem: number
          preco: number
          produto_id: number | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          disponivel?: boolean
          grupo_id: string
          id?: string
          nome: string
          ordem?: number
          preco?: number
          produto_id?: number | null
          tenant_id?: string
        }
        Update: {
          disponivel?: boolean
          grupo_id?: string
          id?: string
          nome?: string
          ordem?: number
          preco?: number
          produto_id?: number | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "complementos_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "grupos_complemento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complementos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complementos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      config: {
        Row: {
          key: string
          tenant_id: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          tenant_id?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          tenant_id?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "config_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      config_delivery: {
        Row: {
          aberto: boolean
          aceite_automatico: boolean
          agendar_dias: number | null
          agendar_limite: number | null
          dias_fechados: NonNullable<Json>
          endereco_origem: string | null
          endereco_origem_bloqueado: boolean
          espelhar_desabilitado: boolean
          faixas_taxa: NonNullable<Json>
          fuso: string
          horario: NonNullable<Json>
          origem_lat: number | null
          origem_lng: number | null
          pedido_minimo: number
          permite_retirada: boolean
          sincronizar_automatico: boolean
          tempo_preparo_min: number
          tenant_id: string
          updated_at: string
          whatsapp_loja: string | null
          whatsapp_no_aceite: boolean
        }
        ComputedFields: never
        Insert: {
          aberto?: boolean
          aceite_automatico?: boolean
          agendar_dias?: number | null
          agendar_limite?: number | null
          dias_fechados?: NonNullable<Json>
          endereco_origem?: string | null
          endereco_origem_bloqueado?: boolean
          espelhar_desabilitado?: boolean
          faixas_taxa?: NonNullable<Json>
          fuso?: string
          horario?: NonNullable<Json>
          origem_lat?: number | null
          origem_lng?: number | null
          pedido_minimo?: number
          permite_retirada?: boolean
          sincronizar_automatico?: boolean
          tempo_preparo_min?: number
          tenant_id: string
          updated_at?: string
          whatsapp_loja?: string | null
          whatsapp_no_aceite?: boolean
        }
        Update: {
          aberto?: boolean
          aceite_automatico?: boolean
          agendar_dias?: number | null
          agendar_limite?: number | null
          dias_fechados?: NonNullable<Json>
          endereco_origem?: string | null
          endereco_origem_bloqueado?: boolean
          espelhar_desabilitado?: boolean
          faixas_taxa?: NonNullable<Json>
          fuso?: string
          horario?: NonNullable<Json>
          origem_lat?: number | null
          origem_lng?: number | null
          pedido_minimo?: number
          permite_retirada?: boolean
          sincronizar_automatico?: boolean
          tempo_preparo_min?: number
          tenant_id?: string
          updated_at?: string
          whatsapp_loja?: string | null
          whatsapp_no_aceite?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "config_delivery_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_entregadores: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          telefone: string | null
          tenant_id: string
          updated_at: string
          valor_por_entrega: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          telefone?: string | null
          tenant_id?: string
          updated_at?: string
          valor_por_entrega?: number
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          telefone?: string | null
          tenant_id?: string
          updated_at?: string
          valor_por_entrega?: number
        }
        Relationships: [
          {
            foreignKeyName: "delivery_entregadores_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_origens: {
        Row: {
          criado_em: string
          id: number
          origem_hash: string
          sem_aparelho: boolean
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          id?: number
          origem_hash: string
          sem_aparelho?: boolean
          tenant_id: string
        }
        Update: {
          criado_em?: string
          id?: number
          origem_hash?: string
          sem_aparelho?: boolean
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_origens_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_pedido_itens: {
        Row: {
          combo_id: string | null
          complementos: NonNullable<Json>
          escolhas_texto: string | null
          id: string
          nome: string
          obs: string | null
          pedido_id: string
          preco_unit: number
          produto_id: number | null
          qtd: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          combo_id?: string | null
          complementos?: NonNullable<Json>
          escolhas_texto?: string | null
          id?: string
          nome: string
          obs?: string | null
          pedido_id: string
          preco_unit: number
          produto_id?: number | null
          qtd?: number
          tenant_id: string
        }
        Update: {
          combo_id?: string | null
          complementos?: NonNullable<Json>
          escolhas_texto?: string | null
          id?: string
          nome?: string
          obs?: string | null
          pedido_id?: string
          preco_unit?: number
          produto_id?: number | null
          qtd?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_pedido_itens_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "delivery_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_pedido_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_pedido_itens_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_pedidos: {
        Row: {
          agendado_em: string | null
          agendado_para: string | null
          bairro: string | null
          cartao_tipo: string | null
          cep: string | null
          cidade: string | null
          cliente_nome: string
          cliente_telefone: string | null
          comanda_agendada: Json | null
          comecar_em: string | null
          complemento_endereco: string | null
          created_at: string
          dispositivo_hash: string | null
          dispositivo_id: string | null
          endereco: string
          entrega_km: number | null
          entrega_lat: number | null
          entrega_lng: number | null
          entregador_id: string | null
          entregador_pago_em: string | null
          forma_pagamento: string
          id: string
          levar_maquininha: boolean
          numero: string
          pending_id: string | null
          status: string
          subtotal: number
          taxa_entrega: number
          tenant_id: string
          tipo_entrega: string
          total: number
          troco_para: number | null
          updated_at: string
          valor_entregador: number | null
        }
        ComputedFields: never
        Insert: {
          agendado_em?: string | null
          agendado_para?: string | null
          bairro?: string | null
          cartao_tipo?: string | null
          cep?: string | null
          cidade?: string | null
          cliente_nome: string
          cliente_telefone?: string | null
          comanda_agendada?: Json | null
          comecar_em?: string | null
          complemento_endereco?: string | null
          created_at?: string
          dispositivo_hash?: string | null
          dispositivo_id?: string | null
          endereco: string
          entrega_km?: number | null
          entrega_lat?: number | null
          entrega_lng?: number | null
          entregador_id?: string | null
          entregador_pago_em?: string | null
          forma_pagamento: string
          id?: string
          levar_maquininha?: boolean
          numero: string
          pending_id?: string | null
          status?: string
          subtotal: number
          taxa_entrega?: number
          tenant_id: string
          tipo_entrega?: string
          total: number
          troco_para?: number | null
          updated_at?: string
          valor_entregador?: number | null
        }
        Update: {
          agendado_em?: string | null
          agendado_para?: string | null
          bairro?: string | null
          cartao_tipo?: string | null
          cep?: string | null
          cidade?: string | null
          cliente_nome?: string
          cliente_telefone?: string | null
          comanda_agendada?: Json | null
          comecar_em?: string | null
          complemento_endereco?: string | null
          created_at?: string
          dispositivo_hash?: string | null
          dispositivo_id?: string | null
          endereco?: string
          entrega_km?: number | null
          entrega_lat?: number | null
          entrega_lng?: number | null
          entregador_id?: string | null
          entregador_pago_em?: string | null
          forma_pagamento?: string
          id?: string
          levar_maquininha?: boolean
          numero?: string
          pending_id?: string | null
          status?: string
          subtotal?: number
          taxa_entrega?: number
          tenant_id?: string
          tipo_entrega?: string
          total?: number
          troco_para?: number | null
          updated_at?: string
          valor_entregador?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_pedidos_entregador_id_fkey"
            columns: ["entregador_id"]
            isOneToOne: false
            referencedRelation: "delivery_entregadores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_pedidos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      estacoes: {
        Row: {
          created_at: string | null
          id: string
          impressoras: NonNullable<Json>
          nome: string
          tenant_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          impressoras?: NonNullable<Json>
          nome: string
          tenant_id?: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          impressoras?: NonNullable<Json>
          nome?: string
          tenant_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estacoes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque: {
        Row: {
          minimo: number
          produto_id: number
          quantidade: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          minimo?: number
          produto_id: number
          quantidade?: number
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          minimo?: number
          produto_id?: number
          quantidade?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_ajustes: {
        Row: {
          ajustado_por: string
          autorizado_por: string
          created_at: string
          id: number
          modo: string
          op_id: string | null
          produto_id: number | null
          produto_nome: string
          quantidade: number
          saldo_antes: number
          saldo_depois: number
          subproduto_id: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          ajustado_por: string
          autorizado_por: string
          created_at?: string
          id?: number
          modo: string
          op_id?: string | null
          produto_id?: number | null
          produto_nome: string
          quantidade: number
          saldo_antes: number
          saldo_depois: number
          subproduto_id?: string | null
          tenant_id: string
        }
        Update: {
          ajustado_por?: string
          autorizado_por?: string
          created_at?: string
          id?: number
          modo?: string
          op_id?: string | null
          produto_id?: number | null
          produto_nome?: string
          quantidade?: number
          saldo_antes?: number
          saldo_depois?: number
          subproduto_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_ajustes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_baixas_aplicadas: {
        Row: {
          aplicada_em: string
          baixa_op_id: string | null
          op_id: string
          produto_id: number | null
          qtd: number
          saiu: number | null
          subproduto_id: string | null
          tenant_id: string | null
          tipo: string
          venda_id: string | null
        }
        ComputedFields: never
        Insert: {
          aplicada_em?: string
          baixa_op_id?: string | null
          op_id: string
          produto_id?: number | null
          qtd: number
          saiu?: number | null
          subproduto_id?: string | null
          tenant_id?: string | null
          tipo?: string
          venda_id?: string | null
        }
        Update: {
          aplicada_em?: string
          baixa_op_id?: string | null
          op_id?: string
          produto_id?: number | null
          qtd?: number
          saiu?: number | null
          subproduto_id?: string | null
          tenant_id?: string | null
          tipo?: string
          venda_id?: string | null
        }
        Relationships: []
      }
      estoque_entradas: {
        Row: {
          created_at: string | null
          data_entrada: string | null
          id: string
          nota_fiscal_id: string | null
          observacao: string | null
          preco_unitario: number | null
          product_id: number | null
          quantidade: number | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          data_entrada?: string | null
          id?: string
          nota_fiscal_id?: string | null
          observacao?: string | null
          preco_unitario?: number | null
          product_id?: number | null
          quantidade?: number | null
          tenant_id?: string
        }
        Update: {
          created_at?: string | null
          data_entrada?: string | null
          id?: string
          nota_fiscal_id?: string | null
          observacao?: string | null
          preco_unitario?: number | null
          product_id?: number | null
          quantidade?: number | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_entradas_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_entradas_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_entradas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_liberacoes: {
        Row: {
          auth_id: string
          autorizado_por: string
          autorizador_auth_id: string
          liberado_ate: string
          liberado_em: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          auth_id: string
          autorizado_por: string
          autorizador_auth_id: string
          liberado_ate: string
          liberado_em?: string
          tenant_id: string
        }
        Update: {
          auth_id?: string
          autorizado_por?: string
          autorizador_auth_id?: string
          liberado_ate?: string
          liberado_em?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_liberacoes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_subprodutos: {
        Row: {
          minimo: number
          quantidade: number
          subproduto_id: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          minimo?: number
          quantidade?: number
          subproduto_id: string
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          minimo?: number
          quantidade?: number
          subproduto_id?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_subprodutos_subproduto_id_fkey"
            columns: ["subproduto_id"]
            isOneToOne: true
            referencedRelation: "subprodutos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_subprodutos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fechamentos: {
        Row: {
          conferido_por_metodo: Json | null
          created_at: string
          data: NonNullable<Json>
          diferenca: number | null
          fundo: number | null
          id: number
          observacao: string | null
          tenant_id: string
          total_conferido: number | null
          total_esperado: number | null
          total_vendas: number | null
          usuario_nome: string | null
          usuario_papel: string | null
        }
        ComputedFields: never
        Insert: {
          conferido_por_metodo?: never
          created_at?: string
          data: NonNullable<Json>
          diferenca?: never
          fundo?: never
          id?: number
          observacao?: never
          tenant_id?: string
          total_conferido?: never
          total_esperado?: never
          total_vendas?: never
          usuario_nome?: never
          usuario_papel?: never
        }
        Update: {
          conferido_por_metodo?: never
          created_at?: string
          data?: NonNullable<Json>
          diferenca?: never
          fundo?: never
          id?: number
          observacao?: never
          tenant_id?: string
          total_conferido?: never
          total_esperado?: never
          total_vendas?: never
          usuario_nome?: never
          usuario_papel?: never
        }
        Relationships: [
          {
            foreignKeyName: "fechamentos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      feedbacks: {
        Row: {
          autor: string | null
          created_at: string
          decidido_em: string | null
          decidido_por: string | null
          decisao_obs: string | null
          id: string
          nota: number | null
          origem: string
          pedido_id: string | null
          plano: string | null
          resolvido: boolean
          tela: string | null
          tenant_id: string
          texto: string
          triagem: string | null
          triagem_em: string | null
          triagem_nota: string | null
        }
        ComputedFields: never
        Insert: {
          autor?: string | null
          created_at?: string
          decidido_em?: string | null
          decidido_por?: string | null
          decisao_obs?: string | null
          id?: string
          nota?: number | null
          origem: string
          pedido_id?: string | null
          plano?: string | null
          resolvido?: boolean
          tela?: string | null
          tenant_id?: string
          texto: string
          triagem?: string | null
          triagem_em?: string | null
          triagem_nota?: string | null
        }
        Update: {
          autor?: string | null
          created_at?: string
          decidido_em?: string | null
          decidido_por?: string | null
          decisao_obs?: string | null
          id?: string
          nota?: number | null
          origem?: string
          pedido_id?: string | null
          plano?: string | null
          resolvido?: boolean
          tela?: string | null
          tenant_id?: string
          texto?: string
          triagem?: string | null
          triagem_em?: string | null
          triagem_nota?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedbacks_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "delivery_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_escolha_itens: {
        Row: {
          ativo: boolean
          created_at: string
          grupo_id: string
          id: string
          ordem: number
          preco_customizado: number | null
          produto_id: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          grupo_id: string
          id?: string
          ordem?: number
          preco_customizado?: number | null
          produto_id: number
          tenant_id?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          grupo_id?: string
          id?: string
          ordem?: number
          preco_customizado?: number | null
          produto_id?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_escolha_itens_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "grupos_escolha"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_escolha_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_escolha_itens_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_subgrupos: {
        Row: {
          grupo_filho_id: string
          grupo_pai_id: string
          id: string
          ordem: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          grupo_filho_id: string
          grupo_pai_id: string
          id?: string
          ordem?: number
          tenant_id?: string
        }
        Update: {
          grupo_filho_id?: string
          grupo_pai_id?: string
          id?: string
          ordem?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_subgrupos_grupo_filho_id_fkey"
            columns: ["grupo_filho_id"]
            isOneToOne: false
            referencedRelation: "grupos_complemento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_subgrupos_grupo_pai_id_fkey"
            columns: ["grupo_pai_id"]
            isOneToOne: false
            referencedRelation: "grupos_complemento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_subgrupos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      grupos_categoria: {
        Row: {
          created_at: string | null
          id: number
          nome: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: never
          nome: string
          tenant_id?: string
        }
        Update: {
          created_at?: string | null
          id?: never
          nome?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupos_categoria_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      grupos_complemento: {
        Row: {
          created_at: string
          id: string
          max_escolhas: number
          min_escolhas: number
          nome: string
          ordem: number
          produto_id: number | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_escolhas?: number
          min_escolhas?: number
          nome: string
          ordem?: number
          produto_id?: number | null
          tenant_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          max_escolhas?: number
          min_escolhas?: number
          nome?: string
          ordem?: number
          produto_id?: number | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupos_complemento_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupos_complemento_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      grupos_escolha: {
        Row: {
          categoria: string | null
          combo_id: string | null
          created_at: string
          id: string
          maximo: number
          minimo: number
          nome: string
          ordem: number
          origem: string
          produto_id: number | null
          regra_preco: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          combo_id?: string | null
          created_at?: string
          id?: string
          maximo?: number
          minimo?: number
          nome: string
          ordem?: number
          origem?: string
          produto_id?: number | null
          regra_preco?: string
          tenant_id?: string
        }
        Update: {
          categoria?: string | null
          combo_id?: string | null
          created_at?: string
          id?: string
          maximo?: number
          minimo?: number
          nome?: string
          ordem?: number
          origem?: string
          produto_id?: number | null
          regra_preco?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupos_escolha_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupos_escolha_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupos_escolha_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_uso: {
        Row: {
          chamadas: number
          dia: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chamadas?: number
          dia?: string
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          chamadas?: number
          dia?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      itens_fiscal: {
        Row: {
          aliquota_cbs: number | null
          aliquota_cofins: number | null
          aliquota_ibs: number | null
          aliquota_icms: number | null
          aliquota_ipi: number | null
          aliquota_is: number | null
          aliquota_pis: number | null
          cest: string | null
          cfop: string | null
          csosn: string | null
          cst_cofins: string | null
          cst_icms: string | null
          cst_ipi: string | null
          cst_pis: string | null
          id: string
          item_id: number
          ncm: string | null
          observacao_fiscal: string | null
          origem_mercadoria: string | null
          reducao_base_icms: number | null
          regime_tributario: string | null
          tenant_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          aliquota_cbs?: number | null
          aliquota_cofins?: number | null
          aliquota_ibs?: number | null
          aliquota_icms?: number | null
          aliquota_ipi?: number | null
          aliquota_is?: number | null
          aliquota_pis?: number | null
          cest?: string | null
          cfop?: string | null
          csosn?: string | null
          cst_cofins?: string | null
          cst_icms?: string | null
          cst_ipi?: string | null
          cst_pis?: string | null
          id?: string
          item_id: number
          ncm?: string | null
          observacao_fiscal?: string | null
          origem_mercadoria?: string | null
          reducao_base_icms?: number | null
          regime_tributario?: string | null
          tenant_id?: string
          updated_at?: string | null
        }
        Update: {
          aliquota_cbs?: number | null
          aliquota_cofins?: number | null
          aliquota_ibs?: number | null
          aliquota_icms?: number | null
          aliquota_ipi?: number | null
          aliquota_is?: number | null
          aliquota_pis?: number | null
          cest?: string | null
          cfop?: string | null
          csosn?: string | null
          cst_cofins?: string | null
          cst_icms?: string | null
          cst_ipi?: string | null
          cst_pis?: string | null
          id?: string
          item_id?: number
          ncm?: string | null
          observacao_fiscal?: string | null
          origem_mercadoria?: string | null
          reducao_base_icms?: number | null
          regime_tributario?: string | null
          tenant_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "itens_fiscal_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_fiscal_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      jarvas_contagem_de_uso: {
        Row: {
          atualizado_em: string
          dia: string
          pela_ia: number
          pela_sugestao: number
          pelo_menu: number
          perguntas_prontas: NonNullable<Json>
          recusadas: number
          tenant_id: string
          tokens_cache_gravados: number
          tokens_cache_lidos: number
          tokens_entrada: number
          tokens_saida: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          dia: string
          pela_ia?: number
          pela_sugestao?: number
          pelo_menu?: number
          perguntas_prontas?: NonNullable<Json>
          recusadas?: number
          tenant_id: string
          tokens_cache_gravados?: number
          tokens_cache_lidos?: number
          tokens_entrada?: number
          tokens_saida?: number
        }
        Update: {
          atualizado_em?: string
          dia?: string
          pela_ia?: number
          pela_sugestao?: number
          pelo_menu?: number
          perguntas_prontas?: NonNullable<Json>
          recusadas?: number
          tenant_id?: string
          tokens_cache_gravados?: number
          tokens_cache_lidos?: number
          tokens_entrada?: number
          tokens_saida?: number
        }
        Relationships: [
          {
            foreignKeyName: "jarvas_contagem_de_uso_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      jarvas_eventos: {
        Row: {
          created_at: string
          id: number
          modulo: string
          operator_auth_id: string | null
          operator_id: string | null
          payload: NonNullable<Json>
          tenant_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          modulo: string
          operator_auth_id?: string | null
          operator_id?: string | null
          payload?: NonNullable<Json>
          tenant_id?: string
          tipo: string
        }
        Update: {
          created_at?: string
          id?: number
          modulo?: string
          operator_auth_id?: string | null
          operator_id?: string | null
          payload?: NonNullable<Json>
          tenant_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "jarvas_eventos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      jarvas_importacoes_cardapio: {
        Row: {
          arquivo: string
          atualizados: NonNullable<Json>
          chave: string | null
          criados: number[]
          desfazer_ate: string
          desfeita_em: string | null
          desfeita_por: string | null
          feita_em: string
          feita_por: string
          feita_por_auth: string
          grupos: number
          id: string
          resultado_desfazer: Json | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          arquivo?: string
          atualizados?: NonNullable<Json>
          chave?: string | null
          criados?: number[]
          desfazer_ate: string
          desfeita_em?: string | null
          desfeita_por?: string | null
          feita_em?: string
          feita_por: string
          feita_por_auth: string
          grupos?: number
          id?: string
          resultado_desfazer?: Json | null
          tenant_id: string
        }
        Update: {
          arquivo?: string
          atualizados?: NonNullable<Json>
          chave?: string | null
          criados?: number[]
          desfazer_ate?: string
          desfeita_em?: string | null
          desfeita_por?: string | null
          feita_em?: string
          feita_por?: string
          feita_por_auth?: string
          grupos?: number
          id?: string
          resultado_desfazer?: Json | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jarvas_importacoes_cardapio_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      jarvas_insights: {
        Row: {
          acao: Json | null
          created_at: string
          descricao: string
          id: string
          modulo: string
          origem: NonNullable<Json>
          severidade: string
          status: string
          status_em: string | null
          status_por: string | null
          tenant_id: string
          tipo: string
          titulo: string
          visibilidade: string
        }
        ComputedFields: never
        Insert: {
          acao?: Json | null
          created_at?: string
          descricao: string
          id?: string
          modulo: string
          origem?: NonNullable<Json>
          severidade?: string
          status?: string
          status_em?: string | null
          status_por?: string | null
          tenant_id?: string
          tipo: string
          titulo: string
          visibilidade?: string
        }
        Update: {
          acao?: Json | null
          created_at?: string
          descricao?: string
          id?: string
          modulo?: string
          origem?: NonNullable<Json>
          severidade?: string
          status?: string
          status_em?: string | null
          status_por?: string | null
          tenant_id?: string
          tipo?: string
          titulo?: string
          visibilidade?: string
        }
        Relationships: [
          {
            foreignKeyName: "jarvas_insights_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      jarvas_metodo_cardapio: {
        Row: {
          atualizado_em: string
          atualizado_por: string
          metodo: NonNullable<Json>
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por: string
          metodo?: NonNullable<Json>
          tenant_id: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string
          metodo?: NonNullable<Json>
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jarvas_metodo_cardapio_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      jarvas_uso_diario: {
        Row: {
          dia: string
          perguntas: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          dia: string
          perguntas?: number
          tenant_id: string
        }
        Update: {
          dia?: string
          perguntas?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jarvas_uso_diario_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos: {
        Row: {
          baixado_em: string | null
          baixado_por: string | null
          cancelado_em: string | null
          cancelado_por: string | null
          categoria: string
          cliente_id: string | null
          competencia: string
          created_at: string
          criado_por: string | null
          descricao: string | null
          id: string
          motivo_cancelamento: string | null
          origem: string
          retroativo: boolean
          status: string
          tenant_id: string
          tipo: string
          valor: number
          vencimento: string | null
          venda_id: string | null
        }
        ComputedFields: never
        Insert: {
          baixado_em?: string | null
          baixado_por?: string | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          categoria: string
          cliente_id?: string | null
          competencia: string
          created_at?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          motivo_cancelamento?: string | null
          origem?: string
          retroativo?: boolean
          status?: string
          tenant_id?: string
          tipo: string
          valor: number
          vencimento?: string | null
          venda_id?: string | null
        }
        Update: {
          baixado_em?: string | null
          baixado_por?: string | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          categoria?: string
          cliente_id?: string | null
          competencia?: string
          created_at?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          motivo_cancelamento?: string | null
          origem?: string
          retroativo?: boolean
          status?: string
          tenant_id?: string
          tipo?: string
          valor?: number
          vencimento?: string | null
          venda_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_venda_id_fkey"
            columns: ["venda_id"]
            isOneToOne: false
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          criado_em: string
          email: string
          id: string
          nome: string
          origem: string
          plano_itens: string[] | null
          plano_total: number | null
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          email: string
          id?: string
          nome: string
          origem?: string
          plano_itens?: string[] | null
          plano_total?: number | null
          whatsapp: string
        }
        Update: {
          criado_em?: string
          email?: string
          id?: string
          nome?: string
          origem?: string
          plano_itens?: string[] | null
          plano_total?: number | null
          whatsapp?: string
        }
        Relationships: []
      }
      locais_impressao: {
        Row: {
          ativo: boolean | null
          created_at: string | null
          descricao: string | null
          id: string
          nome: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          created_at?: string | null
          descricao?: string | null
          id?: string
          nome: string
          tenant_id?: string
        }
        Update: {
          ativo?: boolean | null
          created_at?: string | null
          descricao?: string | null
          id?: string
          nome?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "locais_impressao_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      login_tentativas: {
        Row: {
          bloqueado_ate: string | null
          chave: string
          falhas: number
          janela_inicio: string
        }
        ComputedFields: never
        Insert: {
          bloqueado_ate?: string | null
          chave: string
          falhas?: number
          janela_inicio?: string
        }
        Update: {
          bloqueado_ate?: string | null
          chave?: string
          falhas?: number
          janela_inicio?: string
        }
        Relationships: []
      }
      mesa_qr_codigos: {
        Row: {
          codigo: string
          criado_em: string
          mesa: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          criado_em?: string
          mesa: string
          tenant_id: string
        }
        Update: {
          codigo?: string
          criado_em?: string
          mesa?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mesa_qr_codigos_mesa_fkey"
            columns: ["tenant_id", "mesa"]
            isOneToOne: true
            referencedRelation: "mesas"
            referencedColumns: ["tenant_id", "numero"]
          },
        ]
      }
      mesa_qr_config: {
        Row: {
          aceita_pedidos: boolean
          atualizado_em: string
          atualizado_por: string | null
          categorias: string[]
          ligado: boolean
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          aceita_pedidos?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          categorias?: string[]
          ligado?: boolean
          tenant_id?: string
        }
        Update: {
          aceita_pedidos?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          categorias?: string[]
          ligado?: boolean
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mesa_qr_config_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      mesa_qr_origens: {
        Row: {
          criado_em: string
          id: number
          origem_hash: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          id?: number
          origem_hash: string
          tenant_id: string
        }
        Update: {
          criado_em?: string
          id?: number
          origem_hash?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mesa_qr_origens_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      mesas: {
        Row: {
          capacidade: number | null
          created_at: string | null
          numero: string
          posicao_x: number | null
          posicao_y: number | null
          status_manual: string | null
          tenant_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          capacidade?: number | null
          created_at?: string | null
          numero: string
          posicao_x?: number | null
          posicao_y?: number | null
          status_manual?: string | null
          tenant_id?: string
          updated_at?: string | null
        }
        Update: {
          capacidade?: number | null
          created_at?: string | null
          numero?: string
          posicao_x?: number | null
          posicao_y?: number | null
          status_manual?: string | null
          tenant_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mesas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      nfce_emissao_trava: {
        Row: {
          criado_em: string
          tenant_id: string
          venda_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          tenant_id?: string
          venda_id: string
        }
        Update: {
          criado_em?: string
          tenant_id?: string
          venda_id?: string
        }
        Relationships: []
      }
      nfce_emitidas: {
        Row: {
          c_stat: string | null
          cancelada_em: string | null
          chave: string | null
          created_at: string
          dh_emi: string | null
          id: string
          justificativa_cancelamento: string | null
          motivo: string | null
          numero: number | null
          protocolo: string | null
          protocolo_cancelamento: string | null
          provedor: string | null
          serie: number | null
          status: string
          tenant_id: string
          tentativas: number
          tp_amb: number | null
          tp_emis: number | null
          transmitida_em: string | null
          updated_at: string
          url_qrcode: string | null
          v_nf: number | null
          venda_id: string | null
          x_motivo: string | null
          xml: string | null
          xml_evento: string | null
          xml_tipo: string | null
        }
        ComputedFields: never
        Insert: {
          c_stat?: string | null
          cancelada_em?: string | null
          chave?: string | null
          created_at?: string
          dh_emi?: string | null
          id?: string
          justificativa_cancelamento?: string | null
          motivo?: string | null
          numero?: number | null
          protocolo?: string | null
          protocolo_cancelamento?: string | null
          provedor?: string | null
          serie?: number | null
          status: string
          tenant_id: string
          tentativas?: number
          tp_amb?: number | null
          tp_emis?: number | null
          transmitida_em?: string | null
          updated_at?: string
          url_qrcode?: string | null
          v_nf?: number | null
          venda_id?: string | null
          x_motivo?: string | null
          xml?: string | null
          xml_evento?: string | null
          xml_tipo?: string | null
        }
        Update: {
          c_stat?: string | null
          cancelada_em?: string | null
          chave?: string | null
          created_at?: string
          dh_emi?: string | null
          id?: string
          justificativa_cancelamento?: string | null
          motivo?: string | null
          numero?: number | null
          protocolo?: string | null
          protocolo_cancelamento?: string | null
          provedor?: string | null
          serie?: number | null
          status?: string
          tenant_id?: string
          tentativas?: number
          tp_amb?: number | null
          tp_emis?: number | null
          transmitida_em?: string | null
          updated_at?: string
          url_qrcode?: string | null
          v_nf?: number | null
          venda_id?: string | null
          x_motivo?: string | null
          xml?: string | null
          xml_evento?: string | null
          xml_tipo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nfce_emitidas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      nfce_envio_provedor: {
        Row: {
          chave: string
          criado_em: string
          dh_emi: string
          envio: NonNullable<Json>
          identificador_interno: string
          nota_id: string
          numero: number
          provedor: string
          serie: number
          tenant_id: string
          tp_amb: number
          v_nf: number | null
          venda_id: string
        }
        ComputedFields: never
        Insert: {
          chave: string
          criado_em?: string
          dh_emi: string
          envio: NonNullable<Json>
          identificador_interno: string
          nota_id: string
          numero: number
          provedor?: string
          serie: number
          tenant_id: string
          tp_amb: number
          v_nf?: number | null
          venda_id: string
        }
        Update: {
          chave?: string
          criado_em?: string
          dh_emi?: string
          envio?: NonNullable<Json>
          identificador_interno?: string
          nota_id?: string
          numero?: number
          provedor?: string
          serie?: number
          tenant_id?: string
          tp_amb?: number
          v_nf?: number | null
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "nfce_envio_provedor_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      nfce_inutilizacoes: {
        Row: {
          ano: number
          c_stat: string | null
          created_at: string
          id: string
          justificativa: string
          nnf_fin: number
          nnf_ini: number
          protocolo: string | null
          serie: number
          status: string
          tenant_id: string
          tp_amb: number | null
          x_motivo: string | null
          xml: string | null
        }
        ComputedFields: never
        Insert: {
          ano: number
          c_stat?: string | null
          created_at?: string
          id?: string
          justificativa: string
          nnf_fin: number
          nnf_ini: number
          protocolo?: string | null
          serie: number
          status: string
          tenant_id?: string
          tp_amb?: number | null
          x_motivo?: string | null
          xml?: string | null
        }
        Update: {
          ano?: number
          c_stat?: string | null
          created_at?: string
          id?: string
          justificativa?: string
          nnf_fin?: number
          nnf_ini?: number
          protocolo?: string | null
          serie?: number
          status?: string
          tenant_id?: string
          tp_amb?: number | null
          x_motivo?: string | null
          xml?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nfce_inutilizacoes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notas_fiscais: {
        Row: {
          chave_acesso: string | null
          created_at: string | null
          data_emissao: string | null
          fornecedor_cnpj: string | null
          fornecedor_nome: string | null
          id: string
          numero: string | null
          origem: string | null
          serie: string | null
          status: string | null
          tenant_id: string
          valor_total: number | null
          xml_raw: string | null
        }
        ComputedFields: never
        Insert: {
          chave_acesso?: string | null
          created_at?: string | null
          data_emissao?: string | null
          fornecedor_cnpj?: string | null
          fornecedor_nome?: string | null
          id?: string
          numero?: string | null
          origem?: string | null
          serie?: string | null
          status?: string | null
          tenant_id?: string
          valor_total?: number | null
          xml_raw?: string | null
        }
        Update: {
          chave_acesso?: string | null
          created_at?: string | null
          data_emissao?: string | null
          fornecedor_cnpj?: string | null
          fornecedor_nome?: string | null
          id?: string
          numero?: string | null
          origem?: string | null
          serie?: string | null
          status?: string | null
          tenant_id?: string
          valor_total?: number | null
          xml_raw?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notas_fiscais_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notas_fiscais_itens: {
        Row: {
          codigo_xml: string | null
          descricao_xml: string | null
          fator_conversao: number | null
          id: string
          nota_fiscal_id: string | null
          preco_total: number | null
          preco_unitario: number | null
          product_id: number | null
          quantidade: number | null
          quantidade_estoque: number | null
          tenant_id: string
          unidade_xml: string | null
        }
        ComputedFields: never
        Insert: {
          codigo_xml?: string | null
          descricao_xml?: string | null
          fator_conversao?: number | null
          id?: string
          nota_fiscal_id?: string | null
          preco_total?: number | null
          preco_unitario?: number | null
          product_id?: number | null
          quantidade?: number | null
          quantidade_estoque?: number | null
          tenant_id?: string
          unidade_xml?: string | null
        }
        Update: {
          codigo_xml?: string | null
          descricao_xml?: string | null
          fator_conversao?: number | null
          id?: string
          nota_fiscal_id?: string | null
          preco_total?: number | null
          preco_unitario?: number | null
          product_id?: number | null
          quantidade?: number | null
          quantidade_estoque?: number | null
          tenant_id?: string
          unidade_xml?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notas_fiscais_itens_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_fiscais_itens_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_fiscais_itens_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_logs: {
        Row: {
          action_type: string
          created_at: string
          id: number
          operator_id: string
          payload: Json | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          created_at?: string
          id?: number
          operator_id: string
          payload?: Json | null
          tenant_id?: string
        }
        Update: {
          action_type?: string
          created_at?: string
          id?: number
          operator_id?: string
          payload?: Json | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_logs_arquivo: {
        Row: {
          action_type: string
          arquivado_em: string
          created_at: string
          id: number
          operator_id: string
          payload: Json | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          arquivado_em?: string
          created_at: string
          id: number
          operator_id: string
          payload?: Json | null
          tenant_id: string
        }
        Update: {
          action_type?: string
          arquivado_em?: string
          created_at?: string
          id?: number
          operator_id?: string
          payload?: Json | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_logs_arquivo_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      pautas: {
        Row: {
          atualizada_por: string | null
          contexto: string
          created_at: string
          criada_por: string | null
          envolvidos: string[]
          finalizada_em: string | null
          id: string
          intuito: string
          status: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          atualizada_por?: string | null
          contexto?: string
          created_at?: string
          criada_por?: string | null
          envolvidos?: string[]
          finalizada_em?: string | null
          id?: string
          intuito: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          atualizada_por?: string | null
          contexto?: string
          created_at?: string
          criada_por?: string | null
          envolvidos?: string[]
          finalizada_em?: string | null
          id?: string
          intuito?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      pautas_pessoas: {
        Row: {
          ativo: boolean
          created_at: string
          nome: string
          ordem: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          nome: string
          ordem?: number
          slug: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          nome?: string
          ordem?: number
          slug?: string
        }
        Relationships: []
      }
      pedidos_da_mesa: {
        Row: {
          aparelho: string
          enviado_em: string
          envio: string
          id: string
          itens: NonNullable<Json>
          mesa: string
          pego_aparelho: string | null
          pego_em: string | null
          pego_por: string | null
          resolvido_em: string | null
          resolvido_por: string | null
          resolvido_por_id: number | null
          situacao: string
          tenant_id: string
          vez: number
        }
        ComputedFields: never
        Insert: {
          aparelho: string
          enviado_em?: string
          envio: string
          id?: string
          itens: NonNullable<Json>
          mesa: string
          pego_aparelho?: string | null
          pego_em?: string | null
          pego_por?: string | null
          resolvido_em?: string | null
          resolvido_por?: string | null
          resolvido_por_id?: number | null
          situacao?: string
          tenant_id?: string
          vez?: number
        }
        Update: {
          aparelho?: string
          enviado_em?: string
          envio?: string
          id?: string
          itens?: NonNullable<Json>
          mesa?: string
          pego_aparelho?: string | null
          pego_em?: string | null
          pego_por?: string | null
          resolvido_em?: string | null
          resolvido_por?: string | null
          resolvido_por_id?: number | null
          situacao?: string
          tenant_id?: string
          vez?: number
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_da_mesa_mesa_fkey"
            columns: ["tenant_id", "mesa"]
            isOneToOne: false
            referencedRelation: "mesas"
            referencedColumns: ["tenant_id", "numero"]
          },
          {
            foreignKeyName: "pedidos_da_mesa_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos_de_conta: {
        Row: {
          comanda_id: string
          desfecho: string | null
          encerrado_em: string | null
          encerrado_por: string | null
          encerrado_por_id: number | null
          id: string
          itens_no_pedido: NonNullable<Json>
          origem: string
          pedido_em: string
          pedido_por: string
          pedido_por_id: number | null
          tenant_id: string
          pedido_de_conta_json: Json | null
        }
        ComputedFields: "pedido_de_conta_json"
        Insert: {
          comanda_id: string
          desfecho?: string | null
          encerrado_em?: string | null
          encerrado_por?: string | null
          encerrado_por_id?: number | null
          id?: string
          itens_no_pedido?: NonNullable<Json>
          origem?: string
          pedido_em?: string
          pedido_por: string
          pedido_por_id?: number | null
          tenant_id?: string
        }
        Update: {
          comanda_id?: string
          desfecho?: string | null
          encerrado_em?: string | null
          encerrado_por?: string | null
          encerrado_por_id?: number | null
          id?: string
          itens_no_pedido?: NonNullable<Json>
          origem?: string
          pedido_em?: string
          pedido_por?: string
          pedido_por_id?: number | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_de_conta_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      pending: {
        Row: {
          apelido: string | null
          cliente_id: string | null
          cliente_nome: string | null
          comanda: string | null
          cozinha_rodadas: Json | null
          created_at: string
          created_by: string | null
          editando_desde: string | null
          editando_nome: string | null
          editando_por: string | null
          em_preparo_em: string | null
          garcom: string | null
          id: string
          items: NonNullable<Json>
          mesa: string | null
          note: string | null
          pronto_em: string | null
          status: string
          status_cozinha: string
          tenant_id: string
          total: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apelido?: string | null
          cliente_id?: string | null
          cliente_nome?: string | null
          comanda?: string | null
          cozinha_rodadas?: Json | null
          created_at?: string
          created_by?: string | null
          editando_desde?: string | null
          editando_nome?: string | null
          editando_por?: string | null
          em_preparo_em?: string | null
          garcom?: string | null
          id: string
          items?: NonNullable<Json>
          mesa?: string | null
          note?: string | null
          pronto_em?: string | null
          status?: string
          status_cozinha?: string
          tenant_id?: string
          total?: number | null
          updated_at?: string
        }
        Update: {
          apelido?: string | null
          cliente_id?: string | null
          cliente_nome?: string | null
          comanda?: string | null
          cozinha_rodadas?: Json | null
          created_at?: string
          created_by?: string | null
          editando_desde?: string | null
          editando_nome?: string | null
          editando_por?: string | null
          em_preparo_em?: string | null
          garcom?: string | null
          id?: string
          items?: NonNullable<Json>
          mesa?: string | null
          note?: string | null
          pronto_em?: string | null
          status?: string
          status_cozinha?: string
          tenant_id?: string
          total?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      planos: {
        Row: {
          ativo: boolean
          codigo: string
          jarvas_perguntas_dia: number
          nome: string
          ordem: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          jarvas_perguntas_dia?: number
          nome: string
          ordem: number
        }
        Update: {
          ativo?: boolean
          codigo?: string
          jarvas_perguntas_dia?: number
          nome?: string
          ordem?: number
        }
        Relationships: []
      }
      planos_modulos: {
        Row: {
          modulo_codigo: string
          plano_codigo: string
        }
        ComputedFields: never
        Insert: {
          modulo_codigo: string
          plano_codigo: string
        }
        Update: {
          modulo_codigo?: string
          plano_codigo?: string
        }
        Relationships: [
          {
            foreignKeyName: "planos_modulos_plano_codigo_fkey"
            columns: ["plano_codigo"]
            isOneToOne: false
            referencedRelation: "planos"
            referencedColumns: ["codigo"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          category: string
          codigo_barras: string | null
          emoji: string | null
          fator_consumo_estoque: number | null
          id: number
          name: string
          price: number
          produzivel: boolean
          proxima_validade: string | null
          tenant_id: string
          unidade_consumo: string | null
          unidade_estoque: string
          unidades_compra: NonNullable<Json>
          validade_dias: number | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category: string
          codigo_barras?: string | null
          emoji?: string | null
          fator_consumo_estoque?: number | null
          id?: number
          name: string
          price: number
          produzivel?: boolean
          proxima_validade?: string | null
          tenant_id?: string
          unidade_consumo?: string | null
          unidade_estoque?: string
          unidades_compra?: NonNullable<Json>
          validade_dias?: number | null
        }
        Update: {
          active?: boolean
          category?: string
          codigo_barras?: string | null
          emoji?: string | null
          fator_consumo_estoque?: number | null
          id?: number
          name?: string
          price?: number
          produzivel?: boolean
          proxima_validade?: string | null
          tenant_id?: string
          unidade_consumo?: string | null
          unidade_estoque?: string
          unidades_compra?: NonNullable<Json>
          validade_dias?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      produto_delivery: {
        Row: {
          descricao: string | null
          disponivel: boolean
          foto_url: string | null
          id: string
          ordem: number
          produto_id: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          descricao?: string | null
          disponivel?: boolean
          foto_url?: string | null
          id?: string
          ordem?: number
          produto_id: number
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          descricao?: string | null
          disponivel?: boolean
          foto_url?: string | null
          id?: string
          ordem?: number
          produto_id?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "produto_delivery_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_delivery_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      produto_grupos: {
        Row: {
          grupo_id: string
          id: string
          ordem: number
          produto_id: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          grupo_id: string
          id?: string
          ordem?: number
          produto_id: number
          tenant_id?: string
        }
        Update: {
          grupo_id?: string
          id?: string
          ordem?: number
          produto_id?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "produto_grupos_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "grupos_complemento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_grupos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_grupos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos_em_falta: {
        Row: {
          acabou_em: string
          acabou_por: string
          acabou_por_id: number | null
          id: string
          produto_id: number
          tenant_id: string
          volta_em: string | null
          voltou_em: string | null
          voltou_por: string | null
          voltou_por_id: number | null
        }
        ComputedFields: never
        Insert: {
          acabou_em?: string
          acabou_por: string
          acabou_por_id?: number | null
          id?: string
          produto_id: number
          tenant_id?: string
          volta_em?: string | null
          voltou_em?: string | null
          voltou_por?: string | null
          voltou_por_id?: number | null
        }
        Update: {
          acabou_em?: string
          acabou_por?: string
          acabou_por_id?: number | null
          id?: string
          produto_id?: number
          tenant_id?: string
          volta_em?: string | null
          voltou_em?: string | null
          voltou_por?: string | null
          voltou_por_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "produtos_em_falta_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_em_falta_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permissions: NonNullable<Json>
          role: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          permissions?: NonNullable<Json>
          role: string
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          permissions?: NonNullable<Json>
          role?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      sales: {
        Row: {
          at: string
          data: NonNullable<Json>
          id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          data?: NonNullable<Json>
          id: string
          tenant_id?: string
        }
        Update: {
          at?: string
          data?: NonNullable<Json>
          id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      senha_admin_tentativas: {
        Row: {
          auth_id: string
          falhas: number
          janela_inicio: string
        }
        ComputedFields: never
        Insert: {
          auth_id: string
          falhas?: number
          janela_inicio?: string
        }
        Update: {
          auth_id?: string
          falhas?: number
          janela_inicio?: string
        }
        Relationships: []
      }
      solicitacoes_conta: {
        Row: {
          criado_em: string
          decidido_em: string | null
          decidido_por: string | null
          email: string
          estabelecimento: string
          id: string
          nome: string
          observacao: string | null
          plano_codigo: string | null
          plano_itens: string[] | null
          plano_nome: string | null
          plano_total: number | null
          slug_desejado: string
          status: string
          tenant_id: string | null
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          decidido_em?: string | null
          decidido_por?: string | null
          email: string
          estabelecimento: string
          id?: string
          nome: string
          observacao?: string | null
          plano_codigo?: string | null
          plano_itens?: string[] | null
          plano_nome?: string | null
          plano_total?: number | null
          slug_desejado: string
          status?: string
          tenant_id?: string | null
          whatsapp: string
        }
        Update: {
          criado_em?: string
          decidido_em?: string | null
          decidido_por?: string | null
          email?: string
          estabelecimento?: string
          id?: string
          nome?: string
          observacao?: string | null
          plano_codigo?: string | null
          plano_itens?: string[] | null
          plano_nome?: string | null
          plano_total?: number | null
          slug_desejado?: string
          status?: string
          tenant_id?: string | null
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "solicitacoes_conta_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      subprodutos: {
        Row: {
          ativo: boolean
          categoria: string | null
          controla_estoque: boolean
          created_at: string
          id: string
          nome: string
          preco: number
          tenant_id: string
          unidade_medida: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string | null
          controla_estoque?: boolean
          created_at?: string
          id?: string
          nome: string
          preco?: number
          tenant_id?: string
          unidade_medida?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          categoria?: string | null
          controla_estoque?: boolean
          created_at?: string
          id?: string
          nome?: string
          preco?: number
          tenant_id?: string
          unidade_medida?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subprodutos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      taxas_pagamento: {
        Row: {
          dias: number
          id: number
          metodo: string
          quando: string
          quem: string
          quem_auth: string | null
          quem_nome: string
          taxa: number
          tenant_id: string
          vale_desde: string | null
        }
        ComputedFields: never
        Insert: {
          dias: number
          id?: never
          metodo: string
          quando?: string
          quem: string
          quem_auth?: string | null
          quem_nome: string
          taxa: number
          tenant_id: string
          vale_desde?: string | null
        }
        Update: {
          dias?: number
          id?: never
          metodo?: string
          quando?: string
          quem?: string
          quem_auth?: string | null
          quem_nome?: string
          taxa?: number
          tenant_id?: string
          vale_desde?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "taxas_pagamento_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_addons: {
        Row: {
          addon_codigo: string
          ativado_em: string
          ativo: boolean
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          addon_codigo: string
          ativado_em?: string
          ativo?: boolean
          tenant_id: string
        }
        Update: {
          addon_codigo?: string
          ativado_em?: string
          ativo?: boolean
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_addons_addon_codigo_fkey"
            columns: ["addon_codigo"]
            isOneToOne: false
            referencedRelation: "addons"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "tenant_addons_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_certificado_fiscal: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          cert_secret_id: string
          cnpj: string
          csc_secret_id: string | null
          senha_secret_id: string
          tem_csc: boolean | null
          tenant_id: string
          titular: string
          valido_ate: string
          valido_de: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          cert_secret_id: string
          cnpj: string
          csc_secret_id?: string | null
          senha_secret_id: string
          tem_csc?: never
          tenant_id: string
          titular: string
          valido_ate: string
          valido_de: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          cert_secret_id?: string
          cnpj?: string
          csc_secret_id?: string | null
          senha_secret_id?: string
          tem_csc?: never
          tenant_id?: string
          titular?: string
          valido_ate?: string
          valido_de?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_certificado_fiscal_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_fiscal_config: {
        Row: {
          ambiente: number
          ativo: boolean
          bairro: string | null
          cep: string | null
          cnpj: string | null
          codigo_municipio: string | null
          complemento: string | null
          contingencia_ativa: boolean
          contingencia_desde: string | null
          created_at: string
          crt: number | null
          csc_id: string | null
          fone: string | null
          ie: string | null
          im: string | null
          logradouro: string | null
          municipio: string | null
          nome_fantasia: string | null
          numero_end: string | null
          provedor: string
          proximo_numero: number
          razao_social: string | null
          serie: number
          tenant_id: string
          uf: string
          updated_at: string
          url_autorizacao: string | null
          url_inutilizacao: string | null
          url_qrcode: string | null
          url_recepcao_evento: string | null
        }
        ComputedFields: never
        Insert: {
          ambiente?: number
          ativo?: boolean
          bairro?: string | null
          cep?: string | null
          cnpj?: string | null
          codigo_municipio?: string | null
          complemento?: string | null
          contingencia_ativa?: boolean
          contingencia_desde?: string | null
          created_at?: string
          crt?: number | null
          csc_id?: string | null
          fone?: string | null
          ie?: string | null
          im?: string | null
          logradouro?: string | null
          municipio?: string | null
          nome_fantasia?: string | null
          numero_end?: string | null
          provedor?: string
          proximo_numero?: number
          razao_social?: string | null
          serie?: number
          tenant_id?: string
          uf?: string
          updated_at?: string
          url_autorizacao?: string | null
          url_inutilizacao?: string | null
          url_qrcode?: string | null
          url_recepcao_evento?: string | null
        }
        Update: {
          ambiente?: number
          ativo?: boolean
          bairro?: string | null
          cep?: string | null
          cnpj?: string | null
          codigo_municipio?: string | null
          complemento?: string | null
          contingencia_ativa?: boolean
          contingencia_desde?: string | null
          created_at?: string
          crt?: number | null
          csc_id?: string | null
          fone?: string | null
          ie?: string | null
          im?: string | null
          logradouro?: string | null
          municipio?: string | null
          nome_fantasia?: string | null
          numero_end?: string | null
          provedor?: string
          proximo_numero?: number
          razao_social?: string | null
          serie?: number
          tenant_id?: string
          uf?: string
          updated_at?: string
          url_autorizacao?: string | null
          url_inutilizacao?: string | null
          url_qrcode?: string | null
          url_recepcao_evento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_fiscal_config_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_provedor_fiscal: {
        Row: {
          ambiente: number | null
          atualizado_em: string
          atualizado_por: string | null
          mensagem: string | null
          provedor: string
          situacao: string
          tenant_id: string
          token_secret_id: string | null
        }
        ComputedFields: never
        Insert: {
          ambiente?: number | null
          atualizado_em?: string
          atualizado_por?: string | null
          mensagem?: string | null
          provedor: string
          situacao: string
          tenant_id: string
          token_secret_id?: string | null
        }
        Update: {
          ambiente?: number | null
          atualizado_em?: string
          atualizado_por?: string | null
          mensagem?: string | null
          provedor?: string
          situacao?: string
          tenant_id?: string
          token_secret_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_provedor_fiscal_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          created_at: string
          id: string
          nome: string
          plano_codigo: string
          slug: string
          tema: NonNullable<Json>
          termos_aceitos_em: string | null
          termos_versao: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
          plano_codigo?: string
          slug: string
          tema?: NonNullable<Json>
          termos_aceitos_em?: string | null
          termos_versao?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          plano_codigo?: string
          slug?: string
          tema?: NonNullable<Json>
          termos_aceitos_em?: string | null
          termos_versao?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenants_plano_codigo_fkey"
            columns: ["plano_codigo"]
            isOneToOne: false
            referencedRelation: "planos"
            referencedColumns: ["codigo"]
          },
        ]
      }
      trabalhos_impressao: {
        Row: {
          atualizado_em: string | null
          criado_em: string | null
          documento: NonNullable<Json>
          erro: string | null
          estacao_id: string | null
          id: string
          impresso_em: string | null
          local_impressao_id: string
          status: string
          tenant_id: string
          tentativas: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string | null
          criado_em?: string | null
          documento: NonNullable<Json>
          erro?: string | null
          estacao_id?: string | null
          id?: string
          impresso_em?: string | null
          local_impressao_id: string
          status?: string
          tenant_id?: string
          tentativas?: number
        }
        Update: {
          atualizado_em?: string | null
          criado_em?: string | null
          documento?: NonNullable<Json>
          erro?: string | null
          estacao_id?: string | null
          id?: string
          impresso_em?: string | null
          local_impressao_id?: string
          status?: string
          tenant_id?: string
          tentativas?: number
        }
        Relationships: [
          {
            foreignKeyName: "trabalhos_impressao_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      unidades_medida: {
        Row: {
          abreviacao: string
          created_at: string | null
          id: string
          nome: string
          ordem: number | null
          tenant_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          abreviacao: string
          created_at?: string | null
          id?: string
          nome: string
          ordem?: number | null
          tenant_id?: string
          tipo: string
        }
        Update: {
          abreviacao?: string
          created_at?: string | null
          id?: string
          nome?: string
          ordem?: number | null
          tenant_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "unidades_medida_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          active: boolean
          auth_id: string | null
          id: number
          name: string
          permissions: Json | null
          role: string
          tenant_id: string | null
          username: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          auth_id?: string | null
          id?: number
          name: string
          permissions?: Json | null
          role: string
          tenant_id?: string | null
          username: string
        }
        Update: {
          active?: boolean
          auth_id?: string | null
          id?: number
          name?: string
          permissions?: Json | null
          role?: string
          tenant_id?: string | null
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      venda_itens: {
        Row: {
          cancelado: boolean
          cancelado_por: string | null
          cancelamento_autorizado_por: string | null
          composicao: Json | null
          id: string
          motivo_cancelamento: string | null
          nome: string
          preco: number
          product_id: number | null
          qtd: number
          tenant_id: string
          venda_id: string
        }
        ComputedFields: never
        Insert: {
          cancelado?: boolean
          cancelado_por?: string | null
          cancelamento_autorizado_por?: string | null
          composicao?: Json | null
          id?: string
          motivo_cancelamento?: string | null
          nome: string
          preco: number
          product_id?: number | null
          qtd?: number
          tenant_id?: string
          venda_id: string
        }
        Update: {
          cancelado?: boolean
          cancelado_por?: string | null
          cancelamento_autorizado_por?: string | null
          composicao?: Json | null
          id?: string
          motivo_cancelamento?: string | null
          nome?: string
          preco?: number
          product_id?: number | null
          qtd?: number
          tenant_id?: string
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venda_itens_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_itens_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_itens_venda_id_fkey"
            columns: ["venda_id"]
            isOneToOne: false
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      venda_pagamentos: {
        Row: {
          id: string
          metodo: string
          tenant_id: string
          valor: number
          venda_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          metodo: string
          tenant_id?: string
          valor: number
          venda_id: string
        }
        Update: {
          id?: string
          metodo?: string
          tenant_id?: string
          valor?: number
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venda_pagamentos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_pagamentos_venda_id_fkey"
            columns: ["venda_id"]
            isOneToOne: false
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      vendas: {
        Row: {
          at: string
          cancelada: boolean
          cancelada_em: string | null
          cancelada_por: string | null
          cancelamento_autorizado_por: string | null
          cashier: string | null
          cliente_id: string | null
          comanda: string | null
          delivery_pedido_id: string | null
          id: string
          mesa: string | null
          motivo_cancelamento: string | null
          origem: string
          subtotal: number | null
          taxa_servico: boolean
          tenant_id: string
          total: number
          valor_ajuste: number
          valor_taxa: number
        }
        ComputedFields: never
        Insert: {
          at?: string
          cancelada?: boolean
          cancelada_em?: string | null
          cancelada_por?: string | null
          cancelamento_autorizado_por?: string | null
          cashier?: string | null
          cliente_id?: string | null
          comanda?: string | null
          delivery_pedido_id?: string | null
          id: string
          mesa?: string | null
          motivo_cancelamento?: string | null
          origem?: string
          subtotal?: number | null
          taxa_servico?: boolean
          tenant_id?: string
          total: number
          valor_ajuste?: number
          valor_taxa?: number
        }
        Update: {
          at?: string
          cancelada?: boolean
          cancelada_em?: string | null
          cancelada_por?: string | null
          cancelamento_autorizado_por?: string | null
          cashier?: string | null
          cliente_id?: string | null
          comanda?: string | null
          delivery_pedido_id?: string | null
          id?: string
          mesa?: string | null
          motivo_cancelamento?: string | null
          origem?: string
          subtotal?: number | null
          taxa_servico?: boolean
          tenant_id?: string
          total?: number
          valor_ajuste?: number
          valor_taxa?: number
        }
        Relationships: [
          {
            foreignKeyName: "vendas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_delivery_pedido_id_fkey"
            columns: ["delivery_pedido_id"]
            isOneToOne: false
            referencedRelation: "delivery_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      vigia_aceites: {
        Row: {
          aceito_em: string
          id: number
          migration: string
          mudancas: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          aceito_em?: string
          id?: number
          migration: string
          mudancas?: NonNullable<Json>
        }
        Update: {
          aceito_em?: string
          id?: number
          migration?: string
          mudancas?: NonNullable<Json>
        }
        Relationships: []
      }
      vigia_conferencias: {
        Row: {
          abertas: number
          id: number
          rodou_em: string
        }
        ComputedFields: never
        Insert: {
          abertas: number
          id?: number
          rodou_em?: string
        }
        Update: {
          abertas?: number
          id?: number
          rodou_em?: string
        }
        Relationships: []
      }
      vigia_divergencias: {
        Row: {
          achada_em: string
          hash_encontrado: string | null
          id: number
          objeto: string
          resolvida_em: string | null
          resolvida_por: string | null
          situacao: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          achada_em?: string
          hash_encontrado?: string | null
          id?: number
          objeto: string
          resolvida_em?: string | null
          resolvida_por?: string | null
          situacao: string
          tipo: string
        }
        Update: {
          achada_em?: string
          hash_encontrado?: string | null
          id?: number
          objeto?: string
          resolvida_em?: string | null
          resolvida_por?: string | null
          situacao?: string
          tipo?: string
        }
        Relationships: []
      }
      vigia_referencia: {
        Row: {
          hash: string
          migration: string
          objeto: string
          registrado_em: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          hash: string
          migration: string
          objeto: string
          registrado_em?: string
          tipo: string
        }
        Update: {
          hash?: string
          migration?: string
          objeto?: string
          registrado_em?: string
          tipo?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      abrir_caixa: { Args: { p_fundo: number }; Returns: Json }
      admin_ativo_no_cadastro: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ajustar_estoque: {
        Args: {
          p_modo: string
          p_op_id?: string
          p_produto_id: number
          p_quantidade: number
        }
        Returns: Json
      }
      ajustar_estoque_subproduto: {
        Args: {
          p_modo: string
          p_op_id?: string
          p_quantidade: number
          p_subproduto_id: string
        }
        Returns: Json
      }
      alterar_layout_tenant: {
        Args: { p_layout: string; p_tenant_id: string }
        Returns: {
          created_at: string
          id: string
          nome: string
          plano_codigo: string
          slug: string
          tema: NonNullable<Json>
          termos_aceitos_em: string | null
          termos_versao: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      alterar_plano_tenant: {
        Args: { p_plano_codigo: string; p_tenant_id: string }
        Returns: {
          created_at: string
          id: string
          nome: string
          plano_codigo: string
          slug: string
          tema: NonNullable<Json>
          termos_aceitos_em: string | null
          termos_versao: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      alternar_addon_tenant: {
        Args: { p_addon_codigo: string; p_ativo: boolean; p_tenant_id: string }
        Returns: {
          addon_codigo: string
          ativado_em: string
          ativo: boolean
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tenant_addons"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      analytics_plataforma: {
        Args: { p_dias?: number }
        Returns: {
          faturamento_centavos: number
          pedidos: number
          tenant_id: string
          ultima_venda: string
        }[]
      }
      anotar_pedido_da_mesa: { Args: { p_id: string }; Returns: Json }
      anotar_pedidos_lancados: {
        Args: { p_ids: string[]; p_tenant: string }
        Returns: undefined
      }
      apagar_dados_estabelecimento: {
        Args: { p_confirmacao: string; p_tenant_id: string }
        Returns: Json
      }
      arquivar_operator_logs: {
        Args: { p_dias?: number; p_lote?: number }
        Returns: number
      }
      assinatura_ativa: { Args: { p_tenant_id: string }; Returns: boolean }
      assinatura_atual_ativa: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      atender_chamado_da_mesa: {
        Args: { p_id: string; p_vez: number }
        Returns: Json
      }
      atualizar_identidade_tenant: {
        Args: { p_logo_url?: string; p_nome_exibicao?: string }
        Returns: {
          created_at: string
          id: string
          nome: string
          plano_codigo: string
          slug: string
          tema: NonNullable<Json>
          termos_aceitos_em: string | null
          termos_versao: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      autorizador_pela_senha: { Args: { p_senha: string }; Returns: string }
      autorizar_desconto: {
        Args: {
          p_base: number
          p_modo: string
          p_senha: string
          p_valor: number
          p_venda_id: string
        }
        Returns: Json
      }
      baixar_estoque: {
        Args: { p_op_id?: string; p_produto_id: number; p_qtd: number }
        Returns: {
          minimo: number
          quantidade: number
        }[]
      }
      baixar_estoque_subproduto: {
        Args: { p_op_id?: string; p_qtd: number; p_subproduto_id: string }
        Returns: {
          minimo: number
          quantidade: number
        }[]
      }
      bloquear_estoque: { Args: Record<PropertyKey, never>; Returns: undefined }
      branding_por_slug: {
        Args: { p_slug: string }
        Returns: {
          nome: string
          tema: Json
        }[]
      }
      caixa_ativo_no_cadastro: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      calcular_status_assinatura: {
        Args: {
          p_carencia_dias: number
          p_data_vencimento: string
          p_hoje?: string
        }
        Returns: string
      }
      calcular_taxa_entrega: {
        Args: {
          p_bairro?: string
          p_cep: string
          p_lat?: number
          p_lng?: number
          p_slug: string
        }
        Returns: Json
      }
      cancelar_comanda: {
        Args: { p_comanda_id: string; p_motivo: string; p_senha: string }
        Returns: Json
      }
      cancelar_itens_comanda: {
        Args: {
          p_comanda_id: string
          p_itens: Json
          p_motivo: string
          p_senha: string
        }
        Returns: Json
      }
      cancelar_lancamentos_da_venda: {
        Args: { p_motivo: string; p_venda_id: string }
        Returns: number
      }
      cancelar_venda_devolvendo_estoque: {
        Args: { p_motivo: string; p_senha: string; p_venda_id: string }
        Returns: Json
      }
      cancelar_venda_fechada: {
        Args: { p_motivo: string; p_senha: string; p_venda_id: string }
        Returns: Json
      }
      cardapio_do_salao: {
        Args: { p_categorias: string[]; p_tenant: string }
        Returns: Json
      }
      cardapio_para_pedir: {
        Args: { p_categorias: string[]; p_tenant: string }
        Returns: Json
      }
      cardapio_publico: { Args: { p_slug: string }; Returns: Json }
      cardapio_subgrupos_por_abertura: {
        Args: Record<PropertyKey, never>
        Returns: {
          slug: string
          subgrupos: number
          tenant_id: string
        }[]
      }
      categoria_interna: { Args: { p_categoria: string }; Returns: boolean }
      chave_pix_normalizada: {
        Args: { p_chave: string; p_tipo: string }
        Returns: string
      }
      chave_pix_quem_troca: {
        Args: Record<PropertyKey, never>
        Returns: Record<string, unknown>
      }
      cliente_tem_fiado_em_aberto: {
        Args: { p_cliente_id: string }
        Returns: boolean
      }
      codigos_das_mesas: { Args: Record<PropertyKey, never>; Returns: Json }
      comanda_do_pedido_da_mesa: {
        Args: { p_enviado_em: string; p_id: string; p_tenant: string }
        Returns: string
      }
      comanda_tem_item_ativo: { Args: { p_items: Json }; Returns: boolean }
      comandas_da_mesa: {
        Args: { p_mesa: string; p_tenant: string }
        Returns: {
          certa: boolean
          comanda_id: string
          pedido_id: string
        }[]
      }
      combo_acabou: {
        Args: { p_combo_id: string; p_tenant: string }
        Returns: boolean
      }
      combo_indisponivel: {
        Args: { p_combo_id: string; p_tenant: string }
        Returns: boolean
      }
      comecar_pedido_agendado: {
        Args: { p_mesmo_assim?: boolean; p_pedido_id: string }
        Returns: Json
      }
      concluir_cadastro_self_service: {
        Args: { p_cadastro_id: string; p_username: string }
        Returns: undefined
      }
      confirmar_renovacao_assinatura: {
        Args: {
          p_competencia: string
          p_confirmado_por: string
          p_metodo: string
          p_tenant_id: string
          p_valor: number
        }
        Returns: {
          carencia_dias: number
          ciclo_dias: number
          criado_em: string
          data_inicio: string
          data_vencimento: string
          isencao_motivo: string | null
          isento_ate: string | null
          status: string
          tenant_id: string
          ultima_renovacao: string | null
          valor_mensal: number
        }
        SetofOptions: {
          from: "*"
          to: "assinaturas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      console_vigia_do_banco: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      conta_quem_pede: {
        Args: Record<PropertyKey, never>
        Returns: Record<string, unknown>
      }
      cozinha_assinatura: { Args: { p_item: Json }; Returns: string }
      cozinha_conferir_rodadas: {
        Args: {
          p_antes: Json
          p_comanda: string
          p_depois: Json
          p_rodadas: Json
          p_tenant: string
        }
        Returns: Json
      }
      cozinha_itens_da_comanda: {
        Args: { p_items: Json }
        Returns: {
          chave: string
          item: Json
          ord: number
          qtd: number
        }[]
      }
      cozinha_mover_rodada: {
        Args: {
          p_comanda_id: string
          p_de: string
          p_para: string
          p_rodada: number
        }
        Returns: Json
      }
      cozinha_quem_avisa: {
        Args: Record<PropertyKey, never>
        Returns: Record<string, unknown>
      }
      cozinha_rodada_em: {
        Args: { p_quem: string; p_rodada: Json; p_situacao: string }
        Returns: Json
      }
      cozinha_rodada_inicial: {
        Args: {
          p_chegou_em: string
          p_em_preparo_em: string
          p_items: Json
          p_pronto_em: string
          p_situacao: string
        }
        Returns: Json
      }
      creditar_assinatura: {
        Args: {
          p_meses: number
          p_metodo: string
          p_pagamento_id: string
          p_provedor: string
          p_tenant_id: string
          p_valor: number
        }
        Returns: boolean
      }
      criar_estabelecimento_do_cadastro: {
        Args: { p_cadastro_id: string }
        Returns: {
          created_at: string
          id: string
          nome: string
          plano_codigo: string
          slug: string
          tema: NonNullable<Json>
          termos_aceitos_em: string | null
          termos_versao: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      criar_pedido_delivery: {
        Args: { p_payload: Json; p_slug: string }
        Returns: Json
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      decidir_plano_relato: {
        Args: { p_aprovar: boolean; p_id: string; p_obs?: string }
        Returns: undefined
      }
      decidir_solicitacao_conta: {
        Args: {
          p_id: string
          p_observacao?: string
          p_status: string
          p_tenant_id?: string
        }
        Returns: {
          criado_em: string
          decidido_em: string | null
          decidido_por: string | null
          email: string
          estabelecimento: string
          id: string
          nome: string
          observacao: string | null
          plano_codigo: string | null
          plano_itens: string[] | null
          plano_nome: string | null
          plano_total: number | null
          slug_desejado: string
          status: string
          tenant_id: string | null
          whatsapp: string
        }
        SetofOptions: {
          from: "*"
          to: "solicitacoes_conta"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      definir_isencao_tenant: {
        Args: { p_isento_ate: string; p_motivo?: string; p_tenant_id: string }
        Returns: {
          carencia_dias: number
          ciclo_dias: number
          criado_em: string
          data_inicio: string
          data_vencimento: string
          isencao_motivo: string | null
          isento_ate: string | null
          status: string
          tenant_id: string
          ultima_renovacao: string | null
          valor_mensal: number
        }
        SetofOptions: {
          from: "*"
          to: "assinaturas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      definir_mensalidade_tenant: {
        Args: { p_tenant_id: string; p_valor: number }
        Returns: {
          carencia_dias: number
          ciclo_dias: number
          criado_em: string
          data_inicio: string
          data_vencimento: string
          isencao_motivo: string | null
          isento_ate: string | null
          status: string
          tenant_id: string
          ultima_renovacao: string | null
          valor_mensal: number
        }
        SetofOptions: {
          from: "*"
          to: "assinaturas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delivery_aberto_agora: {
        Args: {
          p_aberto: boolean
          p_agora?: string
          p_fuso?: string
          p_horario: Json
        }
        Returns: boolean
      }
      delivery_abertura: {
        Args: {
          p_agora?: string
          p_dias: number
          p_fuso: string
          p_horario: Json
          p_preparo: number
        }
        Returns: Json
      }
      delivery_baixas_da_venda: { Args: { p_linhas: Json }; Returns: Json }
      delivery_complementos_forma_ok: {
        Args: { p_lista: Json }
        Returns: boolean
      }
      delivery_composicao_do_item: { Args: { p_linha: Json }; Returns: Json }
      delivery_contato_da_loja: { Args: { p_slug: string }; Returns: Json }
      delivery_dia_e_hora: { Args: { p_em: string }; Returns: Json }
      delivery_dia_fechado: {
        Args: { p_dia: string; p_horario: Json }
        Returns: boolean
      }
      delivery_dispositivo_hash: {
        Args: { p_dispositivo: string; p_tenant: string }
        Returns: string
      }
      delivery_distancia_km: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number }
        Returns: number
      }
      delivery_em_falta: {
        Args: { p_pedido_id: string; p_tenant: string }
        Returns: Json
      }
      delivery_faixas_do_horario: {
        Args: { p_horario: Json }
        Returns: {
          abre: number
          dia: number
          fecha: number
        }[]
      }
      delivery_freio_do_agendado: {
        Args: { p_aparelho: string; p_tenant: string }
        Returns: undefined
      }
      delivery_gravados_fora_do_teto: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      delivery_horario_com_fechados: {
        Args: { p_fechados: Json; p_horario: Json }
        Returns: Json
      }
      delivery_janelas: {
        Args: {
          p_agora: string
          p_dias: number
          p_horario: Json
          p_preparo: number
        }
        Returns: string[]
      }
      delivery_lancar_comanda: {
        Args: {
          p_comanda: Json
          p_em: string
          p_pending_id: string
          p_tenant: string
        }
        Returns: undefined
      }
      delivery_opcao_canonica: { Args: { p_id: string }; Returns: string }
      delivery_origem_da_requisicao: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      delivery_origem_do_freio: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      delivery_qtd_do_payload: { Args: { p_valor: Json }; Returns: number }
      delivery_separar_lotados: {
        Args: {
          p_abertura: Json
          p_fuso: string
          p_limite: number
          p_tenant: string
        }
        Returns: Json
      }
      delivery_tenant_por_slug: { Args: { p_slug: string }; Returns: string }
      desconto_autorizado_da_venda: {
        Args: { p_base: number; p_desconto: number; p_venda_id: string }
        Returns: boolean
      }
      desmarcar_produto_acabou: {
        Args: { p_produto_id: number }
        Returns: Json
      }
      eh_socio_pautas: { Args: Record<PropertyKey, never>; Returns: boolean }
      encerrar_pedido_de_conta: {
        Args: { p_desfecho: string; p_pedido_id: string }
        Returns: Json
      }
      endereco_disponivel: { Args: { p_slug: string }; Returns: Json }
      entrada_estoque: {
        Args: { p_delta: number; p_op_id?: string; p_produto_id: number }
        Returns: {
          minimo: number
          quantidade: number
        }[]
      }
      estoque_autorizador_pela_senha: {
        Args: { p_senha: string }
        Returns: number
      }
      estoque_devolver_da_venda: { Args: { p_venda_id: string }; Returns: Json }
      estoque_quem_ajusta: { Args: Record<PropertyKey, never>; Returns: string }
      estornar_credito_assinatura: {
        Args: { p_motivo: string; p_pagamento_id: string; p_provedor: string }
        Returns: boolean
      }
      estornar_pagamento_assinatura: {
        Args: {
          p_estornado_por: string
          p_motivo: string
          p_pagamento_id: string
        }
        Returns: {
          carencia_dias: number
          ciclo_dias: number
          criado_em: string
          data_inicio: string
          data_vencimento: string
          isencao_motivo: string | null
          isento_ate: string | null
          status: string
          tenant_id: string
          ultima_renovacao: string | null
          valor_mensal: number
        }
        SetofOptions: {
          from: "*"
          to: "assinaturas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      excluir_cliente: { Args: { p_cliente_id: string }; Returns: Json }
      excluir_unidade_medida: {
        Args: { p_unidade_id: string }
        Returns: undefined
      }
      exportar_dados_estabelecimento: {
        Args: { p_tenant_id: string }
        Returns: Json
      }
      fechar_caixa: { Args: { p_fechamento: Json }; Returns: Json }
      fiscal_definir_provedor: {
        Args: { p_provedor: string; p_tenant: string }
        Returns: Json
      }
      fiscal_descartar_envio_provedor: {
        Args: { p_nota: string; p_tenant: string }
        Returns: undefined
      }
      fiscal_gravar_certificado: {
        Args: {
          p_cert: string
          p_cnpj: string
          p_senha: string
          p_tenant: string
          p_titular: string
          p_usuario: string
          p_valido_ate: string
          p_valido_de: string
        }
        Returns: undefined
      }
      fiscal_gravar_csc: {
        Args: { p_csc: string; p_tenant: string; p_usuario: string }
        Returns: undefined
      }
      fiscal_gravar_provedor_empresa: {
        Args: {
          p_ambiente: number
          p_mensagem: string
          p_provedor: string
          p_situacao: string
          p_tenant: string
          p_token: string
          p_usuario: string
        }
        Returns: undefined
      }
      fiscal_guardar_envio_provedor: {
        Args: {
          p_chave: string
          p_dh_emi: string
          p_envio: Json
          p_nota: string
          p_numero: number
          p_serie: number
          p_tenant: string
          p_tp_amb: number
          p_v_nf: number
          p_venda: string
        }
        Returns: undefined
      }
      fiscal_ler_credenciais: {
        Args: { p_tenant: string }
        Returns: {
          cert: string
          cnpj: string
          csc: string
          senha: string
          valido_ate: string
          valido_de: string
        }[]
      }
      fiscal_ler_envios_provedor: {
        Args: { p_limite: number; p_tenant: string; p_venda: string }
        Returns: {
          chave: string
          dh_emi: string
          envio: Json
          identificador_interno: string
          nota_id: string
          numero: number
          serie: number
          tp_amb: number
          v_nf: number
          venda_id: string
        }[]
      }
      fiscal_ler_token_provedor: {
        Args: { p_tenant: string }
        Returns: {
          ambiente: number
          provedor: string
          situacao: string
          token: string
        }[]
      }
      fiscal_remover_certificado: {
        Args: { p_tenant: string }
        Returns: undefined
      }
      fiscal_situacao_provedor: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      fiscal_situacao_provedores_plataforma: {
        Args: Record<PropertyKey, never>
        Returns: {
          atualizado_em: string
          mensagem: string
          nome: string
          provedor: string
          situacao: string
          tenant_id: string
        }[]
      }
      fuso_valido: { Args: { p_fuso: string }; Returns: string }
      gestao_ativa_no_cadastro: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      gravar_itens_comanda: {
        Args: {
          p_base_uids?: string[]
          p_id: string
          p_items: Json
          p_total?: number
        }
        Returns: Json
      }
      grupos_do_produto: {
        Args: { p_produto_id: number; p_tenant: string }
        Returns: {
          grupo_id: string
        }[]
      }
      hhmm_para_minutos: { Args: { p_hhmm: string }; Returns: number }
      importar_estoque: { Args: { p_itens: Json }; Returns: Json }
      importar_nota_fiscal: {
        Args: { p_itens: Json; p_nota: Json }
        Returns: {
          minimo: number
          nota_id: string
          produto_id: number
          quantidade: number
        }[]
      }
      impressao_do_aparelho: {
        Args: { p_chave: string; p_tenant: string }
        Returns: string
      }
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      item_da_comanda_cancelado: { Args: { p_item: Json }; Returns: boolean }
      item_pede_escolha: {
        Args: { p_combo_id: string; p_produto_id: number; p_tenant: string }
        Returns: boolean
      }
      itens_cancelados_da_comanda: {
        Args: { p_items: Json }
        Returns: string[]
      }
      itens_do_salao: {
        Args: { p_categorias: string[]; p_tenant: string }
        Returns: {
          acabou: boolean
          categoria: string
          combo_id: string
          descricao: string
          foto_url: string
          inclui: Json
          nome: string
          ordem: number
          preco: number
          produto_id: number
        }[]
      }
      jarvas_acesso_cardapio: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      jarvas_consumir_pergunta: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      jarvas_contar_uso: {
        Args: {
          p_canal: string
          p_dia: string
          p_pergunta?: string
          p_tenant: string
          p_tokens_cache_gravados?: number
          p_tokens_cache_lidos?: number
          p_tokens_entrada?: number
          p_tokens_saida?: number
        }
        Returns: undefined
      }
      jarvas_contar_uso_do_painel: {
        Args: { p_canal: string; p_pergunta?: string }
        Returns: undefined
      }
      jarvas_desfazer_importacao_cardapio: {
        Args: { p_id: string }
        Returns: Json
      }
      jarvas_devolver_pergunta: {
        Args: { p_dia: string; p_tenant: string }
        Returns: undefined
      }
      jarvas_estoque_controlado: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      jarvas_importar_cardapio: {
        Args: {
          p_arquivo: string
          p_atualizar: Json
          p_chave?: string
          p_criar: Json
          p_grupos: Json
        }
        Returns: Json
      }
      jarvas_perguntas_restantes: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      jarvas_portas_do_login: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      jarvas_quem_cadastra_cardapio: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      jarvas_registrar_alerta_estoque: {
        Args: { p_dados?: Json; p_tipo: string }
        Returns: string
      }
      jarvas_resumo_vendas: {
        Args: { p_desde: string; p_limite_produtos?: number }
        Returns: Json
      }
      jarvas_retrato_do_negocio: {
        Args: {
          p_agora?: string
          p_limite_estoque?: number
          p_limite_produtos?: number
        }
        Returns: Json
      }
      jarvas_salvar_metodo_cardapio: { Args: { p_metodo: Json }; Returns: Json }
      lancar_meses_pagos: {
        Args: {
          p_base: string
          p_confirmado_por: string
          p_meses: number
          p_metodo: string
          p_pagamento_gateway: string
          p_tenant_id: string
          p_valor: number
        }
        Returns: undefined
      }
      liberar_estoque: { Args: { p_senha: string }; Returns: Json }
      limpar_jarvas_contagem_de_uso: {
        Args: { p_dias?: number }
        Returns: number
      }
      limpar_jarvas_eventos: {
        Args: { p_dias?: number; p_dias_documento?: number; p_lote?: number }
        Returns: number
      }
      limpar_reserva_mesa: { Args: { mesa_numero: string }; Returns: undefined }
      login_tentativas_chave_grupo: {
        Args: { p_chave: string }
        Returns: string
      }
      login_tentativas_chave_origem: {
        Args: { p_chave: string }
        Returns: string
      }
      login_tentativas_estado: { Args: { p_chave: string }; Returns: Json }
      login_tentativas_falha: { Args: { p_chave: string }; Returns: Json }
      login_tentativas_sucesso: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      marcar_produto_acabou: {
        Args: { p_produto_id: number; p_so_hoje: boolean }
        Returns: Json
      }
      mesa_chamar: {
        Args: { p_codigo: string; p_motivo: string }
        Returns: Json
      }
      mesa_do_codigo: {
        Args: { p_codigo: string }
        Returns: {
          mesa: string
          tenant_id: string
        }[]
      }
      mesa_meus_pedidos: {
        Args: { p_chave: string; p_codigo: string }
        Returns: Json
      }
      mesa_normalizada: { Args: { p_mesa: string }; Returns: string }
      mesa_pedir: {
        Args: {
          p_chave: string
          p_codigo: string
          p_envio: string
          p_itens: Json
        }
        Returns: Json
      }
      mesa_publica: { Args: { p_codigo: string }; Returns: Json }
      mesa_qr_origem_liberada: { Args: { p_tenant: string }; Returns: boolean }
      mesa_situacao: { Args: { p_codigo: string }; Returns: Json }
      meus_pedidos_delivery: {
        Args: { p_dispositivo: string; p_slug: string }
        Returns: Json
      }
      montar_grupo_delivery: {
        Args: { p_depth: number; p_grupo_id: string; p_tenant: string }
        Returns: Json
      }
      montar_grupo_delivery_no: {
        Args: {
          p_caminho: string[]
          p_depth: number
          p_grupo_id: string
          p_restante: number
          p_tenant: string
        }
        Returns: Record<string, unknown>
      }
      montar_grupo_escolha_delivery: {
        Args: { p_grupo_id: string; p_tenant: string }
        Returns: Json
      }
      novo_codigo_de_mesa: { Args: Record<PropertyKey, never>; Returns: string }
      pedido_da_mesa_da_equipe: {
        Args: { p_aparelho: string; p_id: string }
        Returns: {
          aparelho: string
          enviado_em: string
          envio: string
          id: string
          itens: NonNullable<Json>
          mesa: string
          pego_aparelho: string | null
          pego_em: string | null
          pego_por: string | null
          resolvido_em: string | null
          resolvido_por: string | null
          resolvido_por_id: number | null
          situacao: string
          tenant_id: string
          vez: number
        }
        SetofOptions: {
          from: "*"
          to: "pedidos_da_mesa"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      pedido_da_mesa_origem_liberada: {
        Args: { p_tenant: string }
        Returns: boolean
      }
      pedido_de_conta_json: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["pedidos_de_conta"]["Row"],
            Database["public"]["Tables"]["pedidos_de_conta"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      pedidos_do_aparelho: {
        Args: { p_aparelho: string; p_mesa: string; p_tenant: string }
        Returns: Json
      }
      pedir_ajuste_plano_relato: {
        Args: { p_id: string; p_obs: string }
        Returns: undefined
      }
      pedir_conta: { Args: { p_comanda_id: string }; Returns: Json }
      pegar_pedido_da_mesa: {
        Args: { p_aparelho: string; p_id: string }
        Returns: Json
      }
      pode_ver_clientes: { Args: Record<PropertyKey, never>; Returns: boolean }
      preco_grupo_escolha_delivery: {
        Args: { p_precos: number[]; p_regra: string }
        Returns: number
      }
      previa_do_cardapio_da_mesa: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      produto_acabou: {
        Args: { p_produto_id: number; p_tenant: string }
        Returns: boolean
      }
      provisionar_tenant: {
        Args: {
          p_nome: string
          p_plano_codigo?: string
          p_slug?: string
          p_tema?: Json
        }
        Returns: {
          created_at: string
          id: string
          nome: string
          plano_codigo: string
          slug: string
          tema: NonNullable<Json>
          termos_aceitos_em: string | null
          termos_versao: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      proximo_numero_nfce: { Args: { p_tenant_id: string }; Returns: number }
      qr_da_mesa_quem_configura: {
        Args: { p_exige_plano: boolean }
        Returns: string
      }
      qtd_da_opcao: { Args: { p_id: string; p_opcoes: Json }; Returns: number }
      recusar_pedido_da_mesa: {
        Args: { p_aparelho: string; p_id: string }
        Returns: Json
      }
      ref_do_item: {
        Args: { p_combo_id: string; p_produto_id: number }
        Returns: string
      }
      referencias_entre_estabelecimentos: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      registrar_feedback_cliente: {
        Args: {
          p_nota: number
          p_pedido_id?: string
          p_slug: string
          p_texto: string
        }
        Returns: string
      }
      registrar_lead_apex: {
        Args: {
          p_email: string
          p_itens?: string[]
          p_nome: string
          p_total?: number
          p_whatsapp: string
        }
        Returns: Json
      }
      registrar_movimento_caixa: {
        Args: {
          p_motivo: string
          p_senha?: string
          p_tipo: string
          p_valor: number
        }
        Returns: Json
      }
      registrar_pedido_de_conta: {
        Args: {
          p_comanda_id: string
          p_origem: string
          p_por: string
          p_por_id: number
          p_tenant: string
        }
        Returns: {
          comanda_id: string
          desfecho: string | null
          encerrado_em: string | null
          encerrado_por: string | null
          encerrado_por_id: number | null
          id: string
          itens_no_pedido: NonNullable<Json>
          origem: string
          pedido_em: string
          pedido_por: string
          pedido_por_id: number | null
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "pedidos_de_conta"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      registrar_solicitacao_conta: {
        Args: {
          p_email: string
          p_estabelecimento: string
          p_itens?: string[]
          p_nome: string
          p_plano_codigo?: string
          p_plano_nome?: string
          p_slug?: string
          p_total?: number
          p_whatsapp: string
        }
        Returns: Json
      }
      registrar_uso_ia: {
        Args: { p_limite?: number }
        Returns: {
          chamadas: number
          excedeu: boolean
        }[]
      }
      registrar_venda_completa: {
        Args: { p_itens?: Json; p_pagamentos?: Json; p_venda: Json }
        Returns: string
      }
      registrar_venda_delivery: { Args: { p_pedido_id: string }; Returns: Json }
      relatorio_vendas: {
        Args: {
          p_fim: string
          p_inicio: string
          p_limite_produtos?: number
          p_tz?: string
        }
        Returns: Json
      }
      relatos_bug_plataforma: { Args: { p_limite?: number }; Returns: Json }
      remover_chave_pix: { Args: Record<PropertyKey, never>; Returns: Json }
      remover_tenant_provisionado: {
        Args: { p_tenant_id: string }
        Returns: boolean
      }
      renomear_tenant: {
        Args: { p_nome: string; p_tenant_id: string }
        Returns: {
          created_at: string
          id: string
          nome: string
          plano_codigo: string
          slug: string
          tema: NonNullable<Json>
          termos_aceitos_em: string | null
          termos_versao: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resposta_do_pedido_da_mesa: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["pedidos_da_mesa"]["Row"],
            Database["public"]["Tables"]["pedidos_da_mesa"]["ComputedFields"]
          >
          p_resultado: string
        }
        Returns: Json
      }
      salvar_chave_pix: {
        Args: {
          p_chave: string
          p_cidade: string
          p_nome: string
          p_tipo: string
        }
        Returns: Json
      }
      salvar_combo: {
        Args: {
          p_combo_id: string
          p_grupos?: Json
          p_item_principal_id: number
          p_modo: string
          p_nome: string
          p_preco_total: number
          p_produtos: Json
          p_subprodutos: Json
        }
        Returns: string
      }
      salvar_pedido_pela_mesa: { Args: { p_ligado: boolean }; Returns: Json }
      salvar_qr_da_mesa: {
        Args: { p_categorias: string[]; p_ligado: boolean }
        Returns: Json
      }
      salvar_subproduto: {
        Args: {
          p_ativo: boolean
          p_categoria: string
          p_controla_estoque: boolean
          p_id: string
          p_minimo: number
          p_nome: string
          p_preco: number
          p_quantidade: number
          p_unidade_medida: string
        }
        Returns: string
      }
      salvar_taxa_pagamento: {
        Args: {
          p_anteriores?: boolean
          p_dias: number
          p_estabelecimento: string
          p_metodo: string
          p_taxa: number
          p_vale_desde?: string
        }
        Returns: Json
      }
      saude_plataforma: {
        Args: { p_dias?: number }
        Returns: {
          fiscais_paradas: number
          fiscais_recusadas: number
          fiscal_parada_desde: string
          impressao_parada_desde: string
          impressoes_com_erro: number
          impressoes_paradas: number
          tenant_id: string
        }[]
      }
      set_contingencia_fiscal: {
        Args: { p_ativa: boolean }
        Returns: undefined
      }
      sincronizar_status_assinatura: {
        Args: { p_tenant_id: string }
        Returns: string
      }
      situacao_da_mesa: {
        Args: { p_mesa: string; p_tenant: string }
        Returns: Json
      }
      slug_reservado: { Args: { p_slug: string }; Returns: boolean }
      slugify_tenant: { Args: { p_texto: string }; Returns: string }
      super_admin_ativo_no_cadastro: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      taxa_pagamento_quem_muda: {
        Args: Record<PropertyKey, never>
        Returns: Record<string, unknown>
      }
      telefone_br_valido: { Args: { p_tel: string }; Returns: boolean }
      tenant_atual_id: { Args: Record<PropertyKey, never>; Returns: string }
      tenant_atual_tem_addon: { Args: { p_addon: string }; Returns: boolean }
      tenant_atual_tem_modulo: { Args: { p_modulo: string }; Returns: boolean }
      tenant_do_usuario_atual: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      tenant_tem_modulo: {
        Args: { p_modulo: string; p_tenant_id: string }
        Returns: boolean
      }
      texto_comparavel: { Args: { p_texto: string }; Returns: string }
      texto_do_cliente: { Args: { p_texto: string }; Returns: string }
      texto_reais: { Args: { p_valor: number }; Returns: string }
      travar_pedidos_da_mesa: {
        Args: { p_mesa: string; p_tenant: string }
        Returns: undefined
      }
      trocar_codigo_da_mesa: { Args: { p_mesa: string }; Returns: Json }
      verificar_senha_admin: {
        Args: { p_password: string; p_username?: string }
        Returns: boolean
      }
      verificar_senha_relatorio: {
        Args: { p_senha: string; p_usuario: string }
        Returns: string
      }
      vigia_aceitar: { Args: { p_migration: string }; Returns: number }
      vigia_avisar_sentry: {
        Args: { p_abertas: number; p_objetos: string[] }
        Returns: boolean
      }
      vigia_catalogo_atual: {
        Args: Record<PropertyKey, never>
        Returns: {
          hash: string
          objeto: string
          tipo: string
        }[]
      }
      vigia_conferir: { Args: Record<PropertyKey, never>; Returns: number }
      vigia_evento_sentry: {
        Args: { p_abertas: number; p_dsn: string; p_objetos: string[] }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
