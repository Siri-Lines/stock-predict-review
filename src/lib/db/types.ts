
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "demo_theses": {
                  Row: {
                    "added_at": string,"dataset": string,"thesis_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"dataset"?: string,"thesis_id": string
                  }
                  Update: {
                    "added_at"?: string,"dataset"?: string,"thesis_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "demo_theses_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: true
      referencedRelation: "theses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "demo_theses_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: true
      referencedRelation: "thesis_current"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "demo_theses_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: true
      referencedRelation: "thesis_with_demo"
      referencedColumns: ["id"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "created_at": string,"execution_regret": number | null,"id": string,"lesson": string | null,"main_reason": string | null,"opportunity_regret": number | null,"position_regret": number | null,"redo_plan": string | null,"thesis_id": string,"thesis_regret": number | null,"timing_regret": number | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"execution_regret"?: number | null,"id"?: string,"lesson"?: string | null,"main_reason"?: string | null,"opportunity_regret"?: number | null,"position_regret"?: number | null,"redo_plan"?: string | null,"thesis_id": string,"thesis_regret"?: number | null,"timing_regret"?: number | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"execution_regret"?: number | null,"id"?: string,"lesson"?: string | null,"main_reason"?: string | null,"opportunity_regret"?: number | null,"position_regret"?: number | null,"redo_plan"?: string | null,"thesis_id"?: string,"thesis_regret"?: number | null,"timing_regret"?: number | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: true
      referencedRelation: "theses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: true
      referencedRelation: "thesis_current"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: true
      referencedRelation: "thesis_with_demo"
      referencedColumns: ["id"]
    }
                  ]
                },"theses": {
                  Row: {
                    "asset_symbol": string,"bear_case": string | null,"bull_case": string | null,"claim": string,"content_hash": string,"direction": string | null,"id": string,"initial_price": number | null,"initial_price_at": string | null,"initial_price_source": string | null,"invalidation_conditions": NonNullable<Json>,"market": string,"probability": number,"resolve_at": string,"submitted_at": string,"target_currency": string | null,"target_price": number | null,"thesis_text": string,"user_id": string,"thesis_canonical": Json | null,"thesis_hash": string | null
                  }
                  ComputedFields: "thesis_canonical" | "thesis_hash"
                  Insert: {
                    "asset_symbol": string,"bear_case"?: string | null,"bull_case"?: string | null,"claim": string,"content_hash": string,"direction"?: string | null,"id": string,"initial_price"?: number | null,"initial_price_at"?: string | null,"initial_price_source"?: string | null,"invalidation_conditions"?: NonNullable<Json>,"market": string,"probability": number,"resolve_at": string,"submitted_at": string,"target_currency"?: string | null,"target_price"?: number | null,"thesis_text": string,"user_id": string
                  }
                  Update: {
                    "asset_symbol"?: string,"bear_case"?: string | null,"bull_case"?: string | null,"claim"?: string,"content_hash"?: string,"direction"?: string | null,"id"?: string,"initial_price"?: number | null,"initial_price_at"?: string | null,"initial_price_source"?: string | null,"invalidation_conditions"?: NonNullable<Json>,"market"?: string,"probability"?: number,"resolve_at"?: string,"submitted_at"?: string,"target_currency"?: string | null,"target_price"?: number | null,"thesis_text"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"thesis_events": {
                  Row: {
                    "created_at": string,"event_type": string,"id": string,"payload": NonNullable<Json>,"seq": number,"thesis_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_type": string,"id"?: string,"payload"?: NonNullable<Json>,"seq"?: never,"thesis_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_type"?: string,"id"?: string,"payload"?: NonNullable<Json>,"seq"?: never,"thesis_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "thesis_events_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: false
      referencedRelation: "theses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "thesis_events_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: false
      referencedRelation: "thesis_current"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "thesis_events_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: false
      referencedRelation: "thesis_with_demo"
      referencedColumns: ["id"]
    }
                  ]
                },"thesis_trades": {
                  Row: {
                    "created_at": string,"thesis_id": string,"trade_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"thesis_id": string,"trade_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"thesis_id"?: string,"trade_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "thesis_trades_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: false
      referencedRelation: "theses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "thesis_trades_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: false
      referencedRelation: "thesis_current"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "thesis_trades_thesis_id_fkey"
      columns: ["thesis_id"]
isOneToOne: false
      referencedRelation: "thesis_with_demo"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "thesis_trades_trade_id_fkey"
      columns: ["trade_id"]
isOneToOne: false
      referencedRelation: "trades"
      referencedColumns: ["id"]
    }
                  ]
                },"trades": {
                  Row: {
                    "asset_symbol": string,"broker": string | null,"created_at": string,"currency": string,"fees": number,"id": string,"notes": string | null,"price": number,"quantity": number,"side": string,"traded_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_symbol": string,"broker"?: string | null,"created_at"?: string,"currency": string,"fees"?: number,"id"?: string,"notes"?: string | null,"price": number,"quantity": number,"side": string,"traded_at": string,"user_id"?: string
                  }
                  Update: {
                    "asset_symbol"?: string,"broker"?: string | null,"created_at"?: string,"currency"?: string,"fees"?: number,"id"?: string,"notes"?: string | null,"price"?: number,"quantity"?: number,"side"?: string,"traded_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "thesis_current": {
                  Row: {
                    "asset_symbol": string,"claim": string,"current_probability": number | null,"id": string,"initial_probability": number,"market": string,"outcome": boolean | null,"resolution_price": number | null,"resolve_at": string,"resolved_at": string | null,"status": string | null,"submitted_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"thesis_with_demo": {
                  Row: {
                    "asset_symbol": string,"claim": string,"current_probability": number | null,"id": string,"initial_probability": number,"is_demo": boolean | null,"market": string,"outcome": boolean | null,"resolution_price": number | null,"resolve_at": string,"resolved_at": string | null,"status": string | null,"submitted_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "append_update":
{ Args: { "p_new_probability"?: number,"p_reason"?: string,"p_thesis_id": string,"p_update_text": string }; Returns: string
                           },
"can_read_thesis":
{ Args: { "p_thesis_id": string }; Returns: boolean
                           },
"can_read_thesis_trade":
{ Args: { "p_thesis_id": string,"p_trade_id": string }; Returns: boolean
                           },
"can_read_trade":
{ Args: { "p_trade_id": string }; Returns: boolean
                           },
"cancel_thesis":
{ Args: { "p_reason"?: string,"p_thesis_id": string }; Returns: string
                           },
"demo_attempt_tamper":
{ Args: { "p_thesis_id": string }; Returns: string
                           },
"demo_user_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"is_anon":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_demo_thesis":
{ Args: { "p_thesis_id": string }; Returns: boolean
                           },
"owns_thesis":
{ Args: { "p_thesis_id": string }; Returns: boolean
                           },
"resolve_thesis":
{ Args: { "p_note"?: string,"p_outcome": boolean,"p_resolution_price"?: number,"p_thesis_id": string }; Returns: string
                           },
"seed_thesis":
{ Args: { "p_asset_symbol": string,"p_bear_case"?: string,"p_bull_case"?: string,"p_cancel_reason"?: string,"p_cancelled_at"?: string,"p_claim": string,"p_direction"?: string,"p_initial_price"?: number,"p_initial_price_at"?: string,"p_initial_price_source"?: string,"p_market": string,"p_outcome"?: boolean,"p_probability": number,"p_resolution_note"?: string,"p_resolution_price"?: number,"p_resolve_at": string,"p_resolved_at"?: string,"p_review"?: Json,"p_reviewed_at"?: string,"p_submitted_at": string,"p_target_currency"?: string,"p_target_price"?: number,"p_thesis_text": string,"p_update_at"?: string,"p_update_probability"?: number,"p_update_text"?: string }; Returns: string
                           },
"submit_review":
{ Args: { "p_execution_regret"?: number,"p_lesson"?: string,"p_main_reason"?: string,"p_opportunity_regret"?: number,"p_position_regret"?: number,"p_redo_plan"?: string,"p_thesis_id": string,"p_thesis_regret"?: number,"p_timing_regret"?: number }; Returns: string
                           },
"submit_thesis":
{ Args: { "p_asset_symbol": string,"p_bear_case"?: string,"p_bull_case"?: string,"p_claim": string,"p_direction"?: string,"p_initial_price"?: number,"p_initial_price_at"?: string,"p_initial_price_source"?: string,"p_invalidation_conditions"?: Json,"p_market": string,"p_probability": number,"p_resolve_at": string,"p_target_currency"?: string,"p_target_price"?: number,"p_thesis_text": string }; Returns: string
                           },
"thesis_canonical":
{ Args: { "t": Omit<Database["public"]['Tables']["theses"]['Row'], Database["public"]['Tables']["theses"]['ComputedFields']> }; Returns: Json
                           },
"thesis_hash":
{ Args: { "t": Omit<Database["public"]['Tables']["theses"]['Row'], Database["public"]['Tables']["theses"]['ComputedFields']> }; Returns: string
                           },
"verify_thesis":
{ Args: { "p_thesis_id": string }; Returns: {
              "is_valid": boolean,"recomputed_hash": string,"stored_hash": string
            }[]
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
