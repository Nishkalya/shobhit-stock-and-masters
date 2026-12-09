export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      masters: {
        Row: {
          id: string;
          code: string;
          name: string;
          size: string | null;
          category: string;
          party_type?: string | null;
          item_category: string | null;
          uom: string | null;
          updated_at: string;
          status: string;
        };
        Insert: {
          id?: string;
          code: string;
          name: string;
          size?: string | null;
          category: string;
          party_type?: string | null;
          item_category?: string | null;
          uom?: string | null;
          updated_at: string;
          status?: string;
        };
        Update: {
          id?: string;
          code?: string;
          name?: string;
          size?: string | null;
          category?: string;
          party_type?: string | null;
          item_category?: string | null;
          uom?: string | null;
          updated_at?: string;
          status?: string;
        };
        Relationships: [];
      };
      inventory: {
        Row: {
          id: string;
          code: string;
          name: string;
          on_hand: number;
          reorder_at: number;
          location: string;
        };
        Insert: {
          id?: string;
          code: string;
          name: string;
          on_hand?: number;
          reorder_at?: number;
          location?: string;
        };
        Update: {
          id?: string;
          code?: string;
          name?: string;
          on_hand?: number;
          reorder_at?: number;
          location?: string;
        };
        Relationships: [];
      };
      stock_movements: {
        Row: {
          id: string;
          item_name: string;
          code: string;
          direction: string;
          quantity: number;
          reference: string;
          date: string;
        };
        Insert: {
          id?: string;
          item_name: string;
          code: string;
          direction: string;
          quantity: number;
          reference?: string;
          date: string;
        };
        Update: {
          id?: string;
          item_name?: string;
          code?: string;
          direction?: string;
          quantity?: number;
          reference?: string;
          date?: string;
        };
        Relationships: [];
      };
      purchase_orders: {
        Row: {
          id: string;
          po_number: string;
          supplier_name: string;
          date: string;
          status: string;
          items: Json;
        };
        Insert: {
          id?: string;
          po_number: string;
          supplier_name: string;
          date: string;
          status?: string;
          items?: Json;
        };
        Update: {
          id?: string;
          po_number?: string;
          supplier_name?: string;
          date?: string;
          status?: string;
          items?: Json;
        };
        Relationships: [];
      };
      goods_receipts: {
        Row: {
          id: string;
          po_number: string;
          supplier_name: string;
          date: string;
          items: Json;
          notes: string;
        };
        Insert: {
          id?: string;
          po_number: string;
          supplier_name: string;
          date: string;
          items?: Json;
          notes?: string;
        };
        Update: {
          id?: string;
          po_number?: string;
          supplier_name?: string;
          date?: string;
          items?: Json;
          notes?: string;
        };
        Relationships: [];
      };
      vendor_contracts: {
        Row: {
          id: string;
          contract_code: string;
          supplier_name: string;
          item_code: string;
          item_name: string;
          unit_rate: number;
          effective_from: string;
          valid_until: string;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          contract_code: string;
          supplier_name: string;
          item_code: string;
          item_name: string;
          unit_rate?: number;
          effective_from: string;
          valid_until: string;
          status?: string;
          created_at: string;
        };
        Update: {
          id?: string;
          contract_code?: string;
          supplier_name?: string;
          item_code?: string;
          item_name?: string;
          unit_rate?: number;
          effective_from?: string;
          valid_until?: string;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      purchase_lists: {
        Row: {
          id: string;
          list_number: string;
          po_id: string;
          po_number: string;
          supplier_name: string;
          source_format: string;
          raw_payload: string;
          items: Json;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          list_number: string;
          po_id?: string;
          po_number?: string;
          supplier_name: string;
          source_format: string;
          raw_payload?: string;
          items?: Json;
          status?: string;
          created_at: string;
        };
        Update: {
          id?: string;
          list_number?: string;
          po_id?: string;
          po_number?: string;
          supplier_name?: string;
          source_format?: string;
          raw_payload?: string;
          items?: Json;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      dynamic_receipts: {
        Row: {
          id: string;
          receipt_number: string;
          purchase_list_id: string;
          list_number: string;
          supplier_name: string;
          route_type: string;
          route_details: Json;
          items: Json;
          proof_ref: string;
          date: string;
        };
        Insert: {
          id?: string;
          receipt_number: string;
          purchase_list_id: string;
          list_number: string;
          supplier_name: string;
          route_type: string;
          route_details?: Json;
          items?: Json;
          proof_ref?: string;
          date: string;
        };
        Update: {
          id?: string;
          receipt_number?: string;
          purchase_list_id?: string;
          list_number?: string;
          supplier_name?: string;
          route_type?: string;
          route_details?: Json;
          items?: Json;
          proof_ref?: string;
          date?: string;
        };
        Relationships: [];
      };
      vendor_invoices: {
        Row: {
          id: string;
          invoice_number: string;
          purchase_list_id: string;
          receipt_id: string;
          supplier_name: string;
          invoice_date: string;
          items: Json;
          total_expected: number;
          total_invoiced: number;
          variance_amount: number;
          match_status: string;
        };
        Insert: {
          id?: string;
          invoice_number: string;
          purchase_list_id: string;
          receipt_id: string;
          supplier_name: string;
          invoice_date: string;
          items?: Json;
          total_expected?: number;
          total_invoiced?: number;
          variance_amount?: number;
          match_status?: string;
        };
        Update: {
          id?: string;
          invoice_number?: string;
          purchase_list_id?: string;
          receipt_id?: string;
          supplier_name?: string;
          invoice_date?: string;
          items?: Json;
          total_expected?: number;
          total_invoiced?: number;
          variance_amount?: number;
          match_status?: string;
        };
        Relationships: [];
      };
      sale_orders: {
        Row: {
          id: string;
          so_number: string;
          party_id?: string | null;
          party_name?: string | null;
          customer_name: string;
          customer_phone: string | null;
          customer_address: string | null;
          date: string;
          status: string;
          backing_source?: string | null;
          notes?: string | null;
          source_grn_id?: string | null;
          source_grn_number?: string | null;
          source_pi_numbers?: Json | null;
          items: Json;
          invoice_payment?: Json | null;
          payments: Json;
          credit_notes: Json;
        };
        Insert: {
          id?: string;
          so_number: string;
          party_id?: string | null;
          party_name?: string | null;
          customer_name: string;
          customer_phone?: string | null;
          customer_address?: string | null;
          date: string;
          status?: string;
          backing_source?: string | null;
          notes?: string | null;
          source_grn_id?: string | null;
          source_grn_number?: string | null;
          source_pi_numbers?: Json | null;
          items?: Json;
          invoice_payment?: Json | null;
          payments?: Json;
          credit_notes?: Json;
        };
        Update: {
          id?: string;
          so_number?: string;
          party_id?: string | null;
          party_name?: string | null;
          customer_name?: string;
          customer_phone?: string | null;
          customer_address?: string | null;
          date?: string;
          status?: string;
          backing_source?: string | null;
          notes?: string | null;
          source_grn_id?: string | null;
          source_grn_number?: string | null;
          source_pi_numbers?: Json | null;
          items?: Json;
          invoice_payment?: Json | null;
          payments?: Json;
          credit_notes?: Json;
        };
        Relationships: [];
      };
      erp_profiles: {
        Row: {
          id: string;
          user_id: string;
          full_name: string;
          role: string;
          status: string;
          permissions: Json;
          approvals: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          full_name: string;
          role?: string;
          status?: string;
          permissions?: Json;
          approvals?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          full_name?: string;
          role?: string;
          status?: string;
          permissions?: Json;
          approvals?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
