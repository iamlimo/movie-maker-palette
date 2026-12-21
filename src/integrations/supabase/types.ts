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
    PostgrestVersion: "13.0.4"
  }
  public: {
    Tables: {
      banners: {
        Row: {
          created_at: string
          cta_link: string | null
          cta_text: string | null
          display_order: number
          id: string
          image_url: string | null
          is_visible: boolean
          subtitle: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cta_link?: string | null
          cta_text?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_visible?: boolean
          subtitle?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          cta_link?: string | null
          cta_text?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_visible?: boolean
          subtitle?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      cast_crew: {
        Row: {
          bio: string | null
          created_at: string
          id: string
          name: string
          photo_url: string | null
          role: string
          social_links: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          created_at?: string
          id?: string
          name: string
          photo_url?: string | null
          role: string
          social_links?: Json | null
          updated_at?: string
        }
        Update: {
          bio?: string | null
          created_at?: string
          id?: string
          name?: string
          photo_url?: string | null
          role?: string
          social_links?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      compliance_audit_logs: {
        Row: {
          action: string
          created_at: string
          id: string
          metadata: Json | null
          resource_id: string | null
          resource_type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          metadata?: Json | null
          resource_id?: string | null
          resource_type: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          resource_id?: string | null
          resource_type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      content_availability: {
        Row: {
          content_id: string
          content_type: string
          continent: string | null
          created_at: string
          id: string
          region: string | null
          territory_code: string | null
          territory_name: string | null
        }
        ComputedFields: never
        Insert: {
          content_id: string
          content_type: string
          continent?: string | null
          created_at?: string
          id?: string
          region?: string | null
          territory_code?: string | null
          territory_name?: string | null
        }
        Update: {
          content_id?: string
          content_type?: string
          continent?: string | null
          created_at?: string
          id?: string
          region?: string | null
          territory_code?: string | null
          territory_name?: string | null
        }
        Relationships: []
      }
      content_creators: {
        Row: {
          assigned_at: string | null
          content_id: string
          content_type: string
          creator_profile_id: string
          role_at_creation: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          content_id: string
          content_type: string
          creator_profile_id: string
          role_at_creation?: string | null
        }
        Update: {
          assigned_at?: string | null
          content_id?: string
          content_type?: string
          creator_profile_id?: string
          role_at_creation?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_creators_creator_profile_id_fkey"
            columns: ["creator_profile_id"]
            isOneToOne: false
            referencedRelation: "creator_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      content_sections: {
        Row: {
          content_id: string
          content_type: string
          created_at: string
          display_order: number
          id: string
          section_id: string
        }
        ComputedFields: never
        Insert: {
          content_id: string
          content_type: string
          created_at?: string
          display_order?: number
          id?: string
          section_id: string
        }
        Update: {
          content_id?: string
          content_type?: string
          created_at?: string
          display_order?: number
          id?: string
          section_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_sections_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_activation_tokens: {
        Row: {
          created_at: string | null
          creator_profile_id: string | null
          expires_at: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          creator_profile_id?: string | null
          expires_at: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string | null
          creator_profile_id?: string | null
          expires_at?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "creator_activation_tokens_creator_profile_id_fkey"
            columns: ["creator_profile_id"]
            isOneToOne: false
            referencedRelation: "creator_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_profiles: {
        Row: {
          address: string | null
          company_name: string | null
          created_at: string | null
          created_by: string | null
          creator_type: string | null
          display_name: string
          email: string
          id: string
          is_active: boolean | null
          password_not_set: boolean | null
          phone_number: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          company_name?: string | null
          created_at?: string | null
          created_by?: string | null
          creator_type?: string | null
          display_name: string
          email: string
          id?: string
          is_active?: boolean | null
          password_not_set?: boolean | null
          phone_number?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          address?: string | null
          company_name?: string | null
          created_at?: string | null
          created_by?: string | null
          creator_type?: string | null
          display_name?: string
          email?: string
          id?: string
          is_active?: boolean | null
          password_not_set?: boolean | null
          phone_number?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      email_logs: {
        Row: {
          created_at: string | null
          error_message: string | null
          external_id: string | null
          id: string
          recipient_email: string
          sent_at: string | null
          status: string
          subject: string
          template_type: string
          ticket_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          error_message?: string | null
          external_id?: string | null
          id?: string
          recipient_email: string
          sent_at?: string | null
          status?: string
          subject: string
          template_type: string
          ticket_id?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          error_message?: string | null
          external_id?: string | null
          id?: string
          recipient_email?: string
          sent_at?: string | null
          status?: string
          subject?: string
          template_type?: string
          ticket_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_logs_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      episode_cast: {
        Row: {
          cast_crew_id: string
          character_name: string | null
          created_at: string
          credit_order: number | null
          episode_id: string
          id: string
          role_type: string
        }
        ComputedFields: never
        Insert: {
          cast_crew_id: string
          character_name?: string | null
          created_at?: string
          credit_order?: number | null
          episode_id: string
          id?: string
          role_type: string
        }
        Update: {
          cast_crew_id?: string
          character_name?: string | null
          created_at?: string
          credit_order?: number | null
          episode_id?: string
          id?: string
          role_type?: string
        }
        Relationships: []
      }
      episodes: {
        Row: {
          created_at: string
          description: string | null
          duration: number | null
          episode_number: number
          id: string
          price: number
          published_at: string | null
          release_date: string | null
          rental_expiry_duration: number
          season_id: string
          status: Database["public"]["Enums"]["content_status"]
          subtitle_url: string | null
          thumbnail_url: string | null
          title: string
          trailer_url: string | null
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          duration?: number | null
          episode_number: number
          id?: string
          price?: number
          published_at?: string | null
          release_date?: string | null
          rental_expiry_duration?: number
          season_id: string
          status?: Database["public"]["Enums"]["content_status"]
          subtitle_url?: string | null
          thumbnail_url?: string | null
          title: string
          trailer_url?: string | null
          video_url?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          duration?: number | null
          episode_number?: number
          id?: string
          price?: number
          published_at?: string | null
          release_date?: string | null
          rental_expiry_duration?: number
          season_id?: string
          status?: Database["public"]["Enums"]["content_status"]
          subtitle_url?: string | null
          thumbnail_url?: string | null
          title?: string
          trailer_url?: string | null
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "episodes_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          added_at: string
          content_id: string
          content_type: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          content_id: string
          content_type: string
          id?: string
          user_id: string
        }
        Update: {
          added_at?: string
          content_id?: string
          content_type?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      finance_audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          audit_id: string
          created_at: string | null
          details: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          audit_id?: string
          created_at?: string | null
          details?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          audit_id?: string
          created_at?: string | null
          details?: Json | null
        }
        Relationships: []
      }
      genres: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      geographic_territories: {
        Row: {
          active: boolean
          code: string
          continent_name: string
          created_at: string
          name: string
          region_name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          continent_name: string
          created_at?: string
          name: string
          region_name: string
        }
        Update: {
          active?: boolean
          code?: string
          continent_name?: string
          created_at?: string
          name?: string
          region_name?: string
        }
        Relationships: []
      }
      job_applications: {
        Row: {
          cover_letter: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          job_listing_id: string
          linkedin_url: string | null
          notes: string | null
          phone: string | null
          portfolio_url: string | null
          resume_url: string | null
          status: string
          years_of_experience: number | null
        }
        ComputedFields: never
        Insert: {
          cover_letter?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          job_listing_id: string
          linkedin_url?: string | null
          notes?: string | null
          phone?: string | null
          portfolio_url?: string | null
          resume_url?: string | null
          status?: string
          years_of_experience?: number | null
        }
        Update: {
          cover_letter?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          job_listing_id?: string
          linkedin_url?: string | null
          notes?: string | null
          phone?: string | null
          portfolio_url?: string | null
          resume_url?: string | null
          status?: string
          years_of_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "job_applications_job_listing_id_fkey"
            columns: ["job_listing_id"]
            isOneToOne: false
            referencedRelation: "job_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      job_listings: {
        Row: {
          benefits: string | null
          created_at: string
          created_by: string | null
          department: string | null
          description: string | null
          id: string
          location: string | null
          requirements: string | null
          salary_range: string | null
          status: string
          title: string
          type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          benefits?: string | null
          created_at?: string
          created_by?: string | null
          department?: string | null
          description?: string | null
          id?: string
          location?: string | null
          requirements?: string | null
          salary_range?: string | null
          status?: string
          title: string
          type?: string | null
          updated_at?: string
        }
        Update: {
          benefits?: string | null
          created_at?: string
          created_by?: string | null
          department?: string | null
          description?: string | null
          id?: string
          location?: string | null
          requirements?: string | null
          salary_range?: string | null
          status?: string
          title?: string
          type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      movie_cast: {
        Row: {
          cast_crew_id: string
          character_name: string | null
          created_at: string
          credit_order: number | null
          id: string
          movie_id: string
          role_type: string
        }
        ComputedFields: never
        Insert: {
          cast_crew_id: string
          character_name?: string | null
          created_at?: string
          credit_order?: number | null
          id?: string
          movie_id: string
          role_type: string
        }
        Update: {
          cast_crew_id?: string
          character_name?: string | null
          created_at?: string
          credit_order?: number | null
          id?: string
          movie_id?: string
          role_type?: string
        }
        Relationships: []
      }
      movies: {
        Row: {
          age_restriction: number | null
          cast_info: string | null
          content_warnings: string[] | null
          continents: string[]
          created_at: string
          description: string | null
          director: string | null
          duration: number | null
          genre_id: string | null
          id: string
          landscape_poster_url: string | null
          language: string | null
          optimization_metadata: Json | null
          price: number
          production_company: string | null
          rating: string | null
          regions: string[]
          release_date: string | null
          rental_expiry_duration: number | null
          slider_cover_url: string | null
          slug: string
          status: Database["public"]["Enums"]["content_status"]
          subtitle_url: string | null
          territories: string[]
          thumbnail_url: string | null
          title: string
          trailer_url: string | null
          updated_at: string
          uploaded_by: string | null
          video_url: string | null
          viewer_discretion: string | null
        }
        ComputedFields: never
        Insert: {
          age_restriction?: number | null
          cast_info?: string | null
          content_warnings?: string[] | null
          continents?: string[]
          created_at?: string
          description?: string | null
          director?: string | null
          duration?: number | null
          genre_id?: string | null
          id?: string
          landscape_poster_url?: string | null
          language?: string | null
          optimization_metadata?: Json | null
          price?: number
          production_company?: string | null
          rating?: string | null
          regions?: string[]
          release_date?: string | null
          rental_expiry_duration?: number | null
          slider_cover_url?: string | null
          slug: string
          status?: Database["public"]["Enums"]["content_status"]
          subtitle_url?: string | null
          territories?: string[]
          thumbnail_url?: string | null
          title: string
          trailer_url?: string | null
          updated_at?: string
          uploaded_by?: string | null
          video_url?: string | null
          viewer_discretion?: string | null
        }
        Update: {
          age_restriction?: number | null
          cast_info?: string | null
          content_warnings?: string[] | null
          continents?: string[]
          created_at?: string
          description?: string | null
          director?: string | null
          duration?: number | null
          genre_id?: string | null
          id?: string
          landscape_poster_url?: string | null
          language?: string | null
          optimization_metadata?: Json | null
          price?: number
          production_company?: string | null
          rating?: string | null
          regions?: string[]
          release_date?: string | null
          rental_expiry_duration?: number | null
          slider_cover_url?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["content_status"]
          subtitle_url?: string | null
          territories?: string[]
          thumbnail_url?: string | null
          title?: string
          trailer_url?: string | null
          updated_at?: string
          uploaded_by?: string | null
          video_url?: string | null
          viewer_discretion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movies_genre_id_fkey"
            columns: ["genre_id"]
            isOneToOne: false
            referencedRelation: "genres"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          attempts: number | null
          created_at: string
          detail: NonNullable<Json>
          id: string
          message: string | null
          provider_event_id: string | null
          reason: string
          reference: string | null
          rental_intent_id: string | null
          severity: string
          source: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          attempts?: number | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          message?: string | null
          provider_event_id?: string | null
          reason: string
          reference?: string | null
          rental_intent_id?: string | null
          severity?: string
          source: string
          user_id?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          attempts?: number | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          message?: string | null
          provider_event_id?: string | null
          reason?: string
          reference?: string | null
          rental_intent_id?: string | null
          severity?: string
          source?: string
          user_id?: string | null
        }
        Relationships: []
      }
      payment_anomalies: {
        Row: {
          anomaly_type: string
          created_at: string | null
          id: string
          message: string
          paystack_data: Json | null
          paystack_reference: string
          rental_payment_id: string
          resolution_notes: string | null
          resolved: boolean | null
          resolved_at: string | null
          severity: string
        }
        ComputedFields: never
        Insert: {
          anomaly_type: string
          created_at?: string | null
          id?: string
          message: string
          paystack_data?: Json | null
          paystack_reference: string
          rental_payment_id: string
          resolution_notes?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          severity?: string
        }
        Update: {
          anomaly_type?: string
          created_at?: string | null
          id?: string
          message?: string
          paystack_data?: Json | null
          paystack_reference?: string
          rental_payment_id?: string
          resolution_notes?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_anomalies_rental_payment_id_fkey"
            columns: ["rental_payment_id"]
            isOneToOne: false
            referencedRelation: "rental_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_attempts: {
        Row: {
          attempt_number: number
          attempted_at: string
          completed_at: string | null
          error_message: string | null
          id: string
          payment_id: string
          provider_response: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt_number?: number
          attempted_at?: string
          completed_at?: string | null
          error_message?: string | null
          id?: string
          payment_id: string
          provider_response?: Json | null
          status?: string
        }
        Update: {
          attempt_number?: number
          attempted_at?: string
          completed_at?: string | null
          error_message?: string | null
          id?: string
          payment_id?: string
          provider_response?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_attempts_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_audit_log: {
        Row: {
          actor_user_id: string | null
          created_at: string | null
          details: Json | null
          event_type: string
          id: string
          payment_id: string | null
          reference: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string | null
          details?: Json | null
          event_type: string
          id?: string
          payment_id?: string | null
          reference?: string | null
          user_id?: string | null
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string | null
          details?: Json | null
          event_type?: string
          id?: string
          payment_id?: string | null
          reference?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string | null
          currency: string
          enhanced_status:
            | Database["public"]["Enums"]["enhanced_payment_status"]
            | null
          error_message: string | null
          expires_at: string | null
          flow_direction: string | null
          id: string
          intent_id: string
          last_retry_at: string | null
          metadata: Json | null
          method: string | null
          provider: string | null
          provider_reference: string | null
          purpose: string
          reference_id: string | null
          retry_count: number | null
          status: Database["public"]["Enums"]["payment_status"]
          transaction_date: string
          transaction_type:
            | Database["public"]["Enums"]["transaction_type"]
            | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          currency?: string
          enhanced_status?:
            | Database["public"]["Enums"]["enhanced_payment_status"]
            | null
          error_message?: string | null
          expires_at?: string | null
          flow_direction?: string | null
          id?: string
          intent_id?: string
          last_retry_at?: string | null
          metadata?: Json | null
          method?: string | null
          provider?: string | null
          provider_reference?: string | null
          purpose?: string
          reference_id?: string | null
          retry_count?: number | null
          status?: Database["public"]["Enums"]["payment_status"]
          transaction_date?: string
          transaction_type?:
            | Database["public"]["Enums"]["transaction_type"]
            | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string | null
          currency?: string
          enhanced_status?:
            | Database["public"]["Enums"]["enhanced_payment_status"]
            | null
          error_message?: string | null
          expires_at?: string | null
          flow_direction?: string | null
          id?: string
          intent_id?: string
          last_retry_at?: string | null
          metadata?: Json | null
          method?: string | null
          provider?: string | null
          provider_reference?: string | null
          purpose?: string
          reference_id?: string | null
          retry_count?: number | null
          status?: Database["public"]["Enums"]["payment_status"]
          transaction_date?: string
          transaction_type?:
            | Database["public"]["Enums"]["transaction_type"]
            | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      payouts: {
        Row: {
          amount: number
          created_at: string | null
          metadata: Json | null
          payout_date: string | null
          payout_id: string
          producer_id: string | null
          status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          metadata?: Json | null
          payout_date?: string | null
          payout_id?: string
          producer_id?: string | null
          status?: string
          updated_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string | null
          metadata?: Json | null
          payout_date?: string | null
          payout_id?: string
          producer_id?: string | null
          status?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      permissions: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          module: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          module: string
          name: string
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          module?: string
          name?: string
        }
        Relationships: []
      }
      producers: {
        Row: {
          bio: string | null
          company_name: string
          created_at: string
          id: string
          reviewer_id: string | null
          status: Database["public"]["Enums"]["producer_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          company_name: string
          created_at?: string
          id?: string
          reviewer_id?: string | null
          status?: Database["public"]["Enums"]["producer_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          bio?: string | null
          company_name?: string
          created_at?: string
          id?: string
          reviewer_id?: string | null
          status?: Database["public"]["Enums"]["producer_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          country: string | null
          created_at: string
          date_of_birth: string | null
          email: string
          first_name: string | null
          gender: string | null
          id: string
          last_name: string | null
          name: string
          phone_number: string
          profile_image_url: string | null
          status: string | null
          updated_at: string
          user_id: string
          wallet_balance: number
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          date_of_birth?: string | null
          email: string
          first_name?: string | null
          gender?: string | null
          id?: string
          last_name?: string | null
          name: string
          phone_number?: string
          profile_image_url?: string | null
          status?: string | null
          updated_at?: string
          user_id: string
          wallet_balance?: number
        }
        Update: {
          country?: string | null
          created_at?: string
          date_of_birth?: string | null
          email?: string
          first_name?: string | null
          gender?: string | null
          id?: string
          last_name?: string | null
          name?: string
          phone_number?: string
          profile_image_url?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string
          wallet_balance?: number
        }
        Relationships: []
      }
      purchases: {
        Row: {
          content_id: string
          content_type: Database["public"]["Enums"]["content_type"]
          created_at: string
          id: string
          price_paid: number
          purchase_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_id: string
          content_type: Database["public"]["Enums"]["content_type"]
          created_at?: string
          id?: string
          price_paid: number
          purchase_date?: string
          user_id: string
        }
        Update: {
          content_id?: string
          content_type?: Database["public"]["Enums"]["content_type"]
          created_at?: string
          id?: string
          price_paid?: number
          purchase_date?: string
          user_id?: string
        }
        Relationships: []
      }
      push_device_tokens: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      push_notifications: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
          sent_count: number
          target: string
          target_user_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          sent_count?: number
          target?: string
          target_user_id?: string | null
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          sent_count?: number
          target?: string
          target_user_id?: string | null
          title?: string
        }
        Relationships: []
      }
      referral_code_uses: {
        Row: {
          code_id: string
          created_at: string
          discount_applied: number
          id: string
          payment_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_id: string
          created_at?: string
          discount_applied: number
          id?: string
          payment_id?: string | null
          user_id: string
        }
        Update: {
          code_id?: string
          created_at?: string
          discount_applied?: number
          id?: string
          payment_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_code_uses_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "referral_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      referral_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          discount_type: string
          discount_value: number
          id: string
          is_active: boolean
          max_uses: number | null
          max_uses_per_user: number
          min_purchase_amount: number
          times_used: number
          valid_from: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          discount_type: string
          discount_value: number
          id?: string
          is_active?: boolean
          max_uses?: number | null
          max_uses_per_user?: number
          min_purchase_amount?: number
          times_used?: number
          valid_from?: string
          valid_until?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          discount_type?: string
          discount_value?: number
          id?: string
          is_active?: boolean
          max_uses?: number | null
          max_uses_per_user?: number
          min_purchase_amount?: number
          times_used?: number
          valid_from?: string
          valid_until?: string | null
        }
        Relationships: []
      }
      rental_access: {
        Row: {
          created_at: string
          episode_id: string | null
          expires_at: string
          granted_at: string
          id: string
          metadata: NonNullable<Json>
          movie_id: string | null
          rental_intent_id: string | null
          rental_type: string
          revoked_at: string | null
          season_id: string | null
          source: string
          status: Database["public"]["Enums"]["rental_intent_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id?: string | null
          expires_at: string
          granted_at?: string
          id?: string
          metadata?: NonNullable<Json>
          movie_id?: string | null
          rental_intent_id?: string | null
          rental_type: string
          revoked_at?: string | null
          season_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["rental_intent_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          episode_id?: string | null
          expires_at?: string
          granted_at?: string
          id?: string
          metadata?: NonNullable<Json>
          movie_id?: string | null
          rental_intent_id?: string | null
          rental_type?: string
          revoked_at?: string | null
          season_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["rental_intent_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rental_access_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rental_access_movie_id_fkey"
            columns: ["movie_id"]
            isOneToOne: false
            referencedRelation: "movies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rental_access_rental_intent_id_fkey"
            columns: ["rental_intent_id"]
            isOneToOne: false
            referencedRelation: "rental_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rental_access_rental_intent_id_fkey"
            columns: ["rental_intent_id"]
            isOneToOne: false
            referencedRelation: "v_admin_rental_records"
            referencedColumns: ["intent_id"]
          },
          {
            foreignKeyName: "rental_access_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rental_access_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      rental_audit_log: {
        Row: {
          content_id: string | null
          content_type: string | null
          created_at: string | null
          message: string | null
          metadata: Json | null
          rental_access_id: string | null
          rental_intent_id: string | null
          status: string | null
          step: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          content_id?: string | null
          content_type?: string | null
          created_at?: string | null
          message?: string | null
          metadata?: Json | null
          rental_access_id?: string | null
          rental_intent_id?: string | null
          status?: string | null
          step?: string | null
          user_id?: string | null
        }
        Update: {
          content_id?: string | null
          content_type?: string | null
          created_at?: string | null
          message?: string | null
          metadata?: Json | null
          rental_access_id?: string | null
          rental_intent_id?: string | null
          status?: string | null
          step?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      rental_credits: {
        Row: {
          amount_paid: number
          created_at: string
          episode_id: string
          id: string
          is_valid: boolean | null
          rental_date: string
          rental_intent_id: string
          season_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          created_at?: string
          episode_id: string
          id?: string
          is_valid?: boolean | null
          rental_date?: string
          rental_intent_id: string
          season_id: string
          user_id: string
        }
        Update: {
          amount_paid?: number
          created_at?: string
          episode_id?: string
          id?: string
          is_valid?: boolean | null
          rental_date?: string
          rental_intent_id?: string
          season_id?: string
          user_id?: string
        }
        Relationships: []
      }
      rental_intents: {
        Row: {
          created_at: string
          currency: string
          discount_amount: number
          episode_id: string | null
          expires_at: string | null
          failed_at: string | null
          id: string
          metadata: NonNullable<Json>
          movie_id: string | null
          amount_due: number
          paid_at: string | null
          payment_method: string
          paystack_reference: string | null
          price: number
          vat_amount: number
          provider_reference: string | null
          referral_code: string | null
          rental_type: string
          season_id: string | null
          status: Database["public"]["Enums"]["rental_intent_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          discount_amount?: number
          episode_id?: string | null
          expires_at?: string | null
          failed_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          movie_id?: string | null
          amount_due?: number
          paid_at?: string | null
          payment_method: string
          paystack_reference?: string | null
          price: number
          vat_amount?: number
          provider_reference?: string | null
          referral_code?: string | null
          rental_type: string
          season_id?: string | null
          status?: Database["public"]["Enums"]["rental_intent_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          currency?: string
          discount_amount?: number
          episode_id?: string | null
          expires_at?: string | null
          failed_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          movie_id?: string | null
          amount_due?: number
          paid_at?: string | null
          payment_method?: string
          paystack_reference?: string | null
          price?: number
          vat_amount?: number
          provider_reference?: string | null
          referral_code?: string | null
          rental_type?: string
          season_id?: string | null
          status?: Database["public"]["Enums"]["rental_intent_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rental_intents_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rental_intents_movie_id_fkey"
            columns: ["movie_id"]
            isOneToOne: false
            referencedRelation: "movies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rental_intents_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rental_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      rental_payments: {
        Row: {
          amount: number
          completed_at: string | null
          created_at: string | null
          id: string
          metadata: Json | null
          payment_channel: string | null
          payment_status: string | null
          paystack_access_code: string | null
          paystack_reference: string | null
          rental_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          completed_at?: string | null
          created_at?: string | null
          id?: string
          metadata?: Json | null
          payment_channel?: string | null
          payment_status?: string | null
          paystack_access_code?: string | null
          paystack_reference?: string | null
          rental_id: string
          user_id: string
        }
        Update: {
          amount?: number
          completed_at?: string | null
          created_at?: string | null
          id?: string
          metadata?: Json | null
          payment_channel?: string | null
          payment_status?: string | null
          paystack_access_code?: string | null
          paystack_reference?: string | null
          rental_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rental_payments_rental_id_fkey"
            columns: ["rental_id"]
            isOneToOne: false
            referencedRelation: "rentals"
            referencedColumns: ["id"]
          },
        ]
      }
      rentals: {
        Row: {
          content_id: string
          content_type: string
          created_at: string
          expires_at: string
          id: string
          payment_method: string | null
          price: number
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_id: string
          content_type: string
          created_at?: string
          expires_at: string
          id?: string
          payment_method?: string | null
          price: number
          status?: string
          user_id: string
        }
        Update: {
          content_id?: string
          content_type?: string
          created_at?: string
          expires_at?: string
          id?: string
          payment_method?: string | null
          price?: number
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      reward_vouchers: {
        Row: {
          amount: number
          claimed_at: string | null
          created_at: string
          expires_at: string
          id: string
          source_intent_id: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          claimed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          source_intent_id?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          claimed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          source_intent_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          permission_id: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          permission_id: string
          role_id: string
        }
        Update: {
          permission_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      seasons: {
        Row: {
          cover_image_url: string | null
          created_at: string
          description: string | null
          id: string
          price: number
          rental_expiry_duration: number
          season_number: number
          status: Database["public"]["Enums"]["content_status"]
          tv_show_id: string
        }
        ComputedFields: never
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          price?: number
          rental_expiry_duration?: number
          season_number: number
          status?: Database["public"]["Enums"]["content_status"]
          tv_show_id: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          price?: number
          rental_expiry_duration?: number
          season_number?: number
          status?: Database["public"]["Enums"]["content_status"]
          tv_show_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seasons_tv_show_id_fkey"
            columns: ["tv_show_id"]
            isOneToOne: false
            referencedRelation: "tv_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      sections: {
        Row: {
          created_at: string
          display_order: number
          id: string
          is_visible: boolean
          subtitle: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          is_visible?: boolean
          subtitle?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          is_visible?: boolean
          subtitle?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      slider_items: {
        Row: {
          content_id: string
          content_type: string
          created_at: string
          description: string | null
          genre: string | null
          id: string
          is_featured: boolean
          is_rentable: boolean
          poster_url: string | null
          price: number
          promotion_badge_text: string | null
          promotion_ends_at: string | null
          promotion_priority: number
          promotion_starts_at: string | null
          promotion_type: Database["public"]["Enums"]["promotion_type"]
          rating: string | null
          release_date: string | null
          sort_order: number
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_id: string
          content_type: string
          created_at?: string
          description?: string | null
          genre?: string | null
          id?: string
          is_featured?: boolean
          is_rentable?: boolean
          poster_url?: string | null
          price?: number
          promotion_badge_text?: string | null
          promotion_ends_at?: string | null
          promotion_priority?: number
          promotion_starts_at?: string | null
          promotion_type?: Database["public"]["Enums"]["promotion_type"]
          rating?: string | null
          release_date?: string | null
          sort_order?: number
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          content_id?: string
          content_type?: string
          created_at?: string
          description?: string | null
          genre?: string | null
          id?: string
          is_featured?: boolean
          is_rentable?: boolean
          poster_url?: string | null
          price?: number
          promotion_badge_text?: string | null
          promotion_ends_at?: string | null
          promotion_priority?: number
          promotion_starts_at?: string | null
          promotion_type?: Database["public"]["Enums"]["promotion_type"]
          rating?: string | null
          release_date?: string | null
          sort_order?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      submissions: {
        Row: {
          description: string | null
          file_url: string | null
          id: string
          producer_id: string
          review_notes: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: Database["public"]["Enums"]["submission_status"]
          submitted_at: string
          title: string
          type: Database["public"]["Enums"]["submission_type"]
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          file_url?: string | null
          id?: string
          producer_id: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: Database["public"]["Enums"]["submission_status"]
          submitted_at?: string
          title: string
          type: Database["public"]["Enums"]["submission_type"]
        }
        Update: {
          description?: string | null
          file_url?: string | null
          id?: string
          producer_id?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: Database["public"]["Enums"]["submission_status"]
          submitted_at?: string
          title?: string
          type?: Database["public"]["Enums"]["submission_type"]
        }
        Relationships: [
          {
            foreignKeyName: "submissions_producer_id_fkey"
            columns: ["producer_id"]
            isOneToOne: false
            referencedRelation: "producers"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_activity_log: {
        Row: {
          action: string
          created_at: string | null
          id: string
          new_value: string | null
          old_value: string | null
          performed_by: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          performed_by: string
          ticket_id: string
        }
        Update: {
          action?: string
          created_at?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          performed_by?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_activity_log_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_comments: {
        Row: {
          author_id: string
          comment_text: string
          created_at: string | null
          id: string
          is_internal: boolean | null
          ticket_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          comment_text: string
          created_at?: string | null
          id?: string
          is_internal?: boolean | null
          ticket_id: string
          updated_at?: string | null
        }
        Update: {
          author_id?: string
          comment_text?: string
          created_at?: string | null
          id?: string
          is_internal?: boolean | null
          ticket_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ticket_comments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_templates: {
        Row: {
          category: string
          created_at: string | null
          id: string
          internal_note_template: string | null
          name: string
          suggested_priority: string | null
          title: string
          updated_at: string | null
          user_message_template: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string | null
          id?: string
          internal_note_template?: string | null
          name: string
          suggested_priority?: string | null
          title: string
          updated_at?: string | null
          user_message_template?: string | null
        }
        Update: {
          category?: string
          created_at?: string | null
          id?: string
          internal_note_template?: string | null
          name?: string
          suggested_priority?: string | null
          title?: string
          updated_at?: string | null
          user_message_template?: string | null
        }
        Relationships: []
      }
      tickets: {
        Row: {
          assigned_team: string | null
          assigned_to: string | null
          attached_content_id: string | null
          attached_payment_id: string | null
          category: string
          created_at: string | null
          created_by: string
          description: string | null
          id: string
          include_system_logs: boolean | null
          internal_notes: string | null
          is_admin_created: boolean | null
          notification_sent: boolean | null
          priority: string
          resolved_at: string | null
          status: string
          template_used: string | null
          ticket_number: string
          title: string
          updated_at: string | null
          user_id: string
          user_message: string
          user_type: string
        }
        ComputedFields: never
        Insert: {
          assigned_team?: string | null
          assigned_to?: string | null
          attached_content_id?: string | null
          attached_payment_id?: string | null
          category: string
          created_at?: string | null
          created_by: string
          description?: string | null
          id?: string
          include_system_logs?: boolean | null
          internal_notes?: string | null
          is_admin_created?: boolean | null
          notification_sent?: boolean | null
          priority?: string
          resolved_at?: string | null
          status?: string
          template_used?: string | null
          ticket_number?: string
          title: string
          updated_at?: string | null
          user_id: string
          user_message: string
          user_type?: string
        }
        Update: {
          assigned_team?: string | null
          assigned_to?: string | null
          attached_content_id?: string | null
          attached_payment_id?: string | null
          category?: string
          created_at?: string | null
          created_by?: string
          description?: string | null
          id?: string
          include_system_logs?: boolean | null
          internal_notes?: string | null
          is_admin_created?: boolean | null
          notification_sent?: boolean | null
          priority?: string
          resolved_at?: string | null
          status?: string
          template_used?: string | null
          ticket_number?: string
          title?: string
          updated_at?: string | null
          user_id?: string
          user_message?: string
          user_type?: string
        }
        Relationships: []
      }
      transactions_ledger: {
        Row: {
          amount: number
          created_at: string | null
          description: string | null
          ledger_id: string
          party: string
          party_id: string | null
          payment_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          description?: string | null
          ledger_id?: string
          party: string
          party_id?: string | null
          payment_id?: string | null
          user_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string | null
          description?: string | null
          ledger_id?: string
          party?: string
          party_id?: string | null
          payment_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_ledger_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_show_cast: {
        Row: {
          cast_crew_id: string
          character_name: string | null
          created_at: string
          credit_order: number | null
          id: string
          role_type: string
          tv_show_id: string
        }
        ComputedFields: never
        Insert: {
          cast_crew_id: string
          character_name?: string | null
          created_at?: string
          credit_order?: number | null
          id?: string
          role_type: string
          tv_show_id: string
        }
        Update: {
          cast_crew_id?: string
          character_name?: string | null
          created_at?: string
          credit_order?: number | null
          id?: string
          role_type?: string
          tv_show_id?: string
        }
        Relationships: []
      }
      tv_shows: {
        Row: {
          age_restriction: number | null
          cast_info: string | null
          content_warnings: string[] | null
          continents: string[]
          created_at: string
          description: string | null
          director: string | null
          genre_id: string | null
          genres: string[] | null
          id: string
          landscape_poster_url: string | null
          language: string | null
          optimization_metadata: Json | null
          price: number
          production_company: string | null
          rating: string | null
          regions: string[]
          release_date: string | null
          slider_cover_url: string | null
          slug: string
          status: Database["public"]["Enums"]["content_status"]
          territories: string[]
          thumbnail_url: string | null
          title: string
          trailer_url: string | null
          updated_at: string
          uploaded_by: string | null
          viewer_discretion: string | null
        }
        ComputedFields: never
        Insert: {
          age_restriction?: number | null
          cast_info?: string | null
          content_warnings?: string[] | null
          continents?: string[]
          created_at?: string
          description?: string | null
          director?: string | null
          genre_id?: string | null
          genres?: string[] | null
          id?: string
          landscape_poster_url?: string | null
          language?: string | null
          optimization_metadata?: Json | null
          price?: number
          production_company?: string | null
          rating?: string | null
          regions?: string[]
          release_date?: string | null
          slider_cover_url?: string | null
          slug: string
          status?: Database["public"]["Enums"]["content_status"]
          territories?: string[]
          thumbnail_url?: string | null
          title: string
          trailer_url?: string | null
          updated_at?: string
          uploaded_by?: string | null
          viewer_discretion?: string | null
        }
        Update: {
          age_restriction?: number | null
          cast_info?: string | null
          content_warnings?: string[] | null
          continents?: string[]
          created_at?: string
          description?: string | null
          director?: string | null
          genre_id?: string | null
          genres?: string[] | null
          id?: string
          landscape_poster_url?: string | null
          language?: string | null
          optimization_metadata?: Json | null
          price?: number
          production_company?: string | null
          rating?: string | null
          regions?: string[]
          release_date?: string | null
          slider_cover_url?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["content_status"]
          territories?: string[]
          thumbnail_url?: string | null
          title?: string
          trailer_url?: string | null
          updated_at?: string
          uploaded_by?: string | null
          viewer_discretion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_shows_genre_id_fkey"
            columns: ["genre_id"]
            isOneToOne: false
            referencedRelation: "genres"
            referencedColumns: ["id"]
          },
        ]
      }
      user_payments: {
        Row: {
          access_expires_at: string
          amount: number
          created_at: string
          id: string
          payment_status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_expires_at: string
          amount: number
          created_at?: string
          id?: string
          payment_status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_expires_at?: string
          amount?: number
          created_at?: string
          id?: string
          payment_status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_preferences: {
        Row: {
          auto_play: boolean | null
          created_at: string
          email_notifications: boolean | null
          id: string
          preferred_genres: string[] | null
          preferred_language: string | null
          push_notifications: boolean | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_play?: boolean | null
          created_at?: string
          email_notifications?: boolean | null
          id?: string
          preferred_genres?: string[] | null
          preferred_language?: string | null
          push_notifications?: boolean | null
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_play?: boolean | null
          created_at?: string
          email_notifications?: boolean | null
          id?: string
          preferred_genres?: string[] | null
          preferred_language?: string | null
          push_notifications?: boolean | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_referral_codes: {
        Row: {
          code: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_referrals: {
        Row: {
          code: string
          created_at: string
          id: string
          qualified_at: string | null
          qualifying_intent_id: string | null
          referred_id: string
          referred_reward: number
          referrer_id: string
          referrer_reward: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          qualified_at?: string | null
          qualifying_intent_id?: string | null
          referred_id: string
          referred_reward?: number
          referrer_id: string
          referrer_reward?: number
          status?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          qualified_at?: string | null
          qualifying_intent_id?: string | null
          referred_id?: string
          referred_reward?: number
          referrer_id?: string
          referrer_reward?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          role_id: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          role_id?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          role_id?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_watch_hour_totals: {
        Row: {
          completed_reward_blocks: number
          credited_reward_minutes: number
          credited_reward_value_kobo: number
          last_watched_at: string | null
          pending_reward_minutes: number
          pending_reward_value_kobo: number
          remaining_minutes: number
          status: string
          total_eligible_minutes: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_reward_blocks?: number
          credited_reward_minutes?: number
          credited_reward_value_kobo?: number
          last_watched_at?: string | null
          pending_reward_minutes?: number
          pending_reward_value_kobo?: number
          remaining_minutes?: number
          status?: string
          total_eligible_minutes?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_reward_blocks?: number
          credited_reward_minutes?: number
          credited_reward_value_kobo?: number
          last_watched_at?: string | null
          pending_reward_minutes?: number
          pending_reward_value_kobo?: number
          remaining_minutes?: number
          status?: string
          total_eligible_minutes?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      wallet_transactions: {
        Row: {
          amount: number
          balance_after: number
          balance_before: number
          created_at: string
          description: string | null
          id: string
          metadata: Json | null
          payment_id: string | null
          reference: string
          transaction_type: string
          user_id: string
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          balance_before: number
          created_at?: string
          description?: string | null
          id?: string
          metadata?: Json | null
          payment_id?: string | null
          reference: string
          transaction_type: string
          user_id: string
          wallet_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          balance_before?: number
          created_at?: string
          description?: string | null
          id?: string
          metadata?: Json | null
          payment_id?: string | null
          reference?: string
          transaction_type?: string
          user_id?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["wallet_id"]
          },
        ]
      }
      wallets: {
        Row: {
          balance: number
          created_at: string
          id: string
          updated_at: string | null
          user_id: string | null
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          id?: string
          updated_at?: string | null
          user_id?: string | null
          wallet_id?: string
        }
        Update: {
          balance?: number
          created_at?: string
          id?: string
          updated_at?: string | null
          user_id?: string | null
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      watch_history: {
        Row: {
          completed: boolean | null
          content_id: string
          content_type: string
          created_at: string
          hidden_from_continue_watching: boolean
          id: string
          last_watched_at: string
          playback_position: number | null
          progress: number | null
          updated_at: string
          user_id: string
          video_duration: number | null
        }
        ComputedFields: never
        Insert: {
          completed?: boolean | null
          content_id: string
          content_type: string
          created_at?: string
          hidden_from_continue_watching?: boolean
          id?: string
          last_watched_at?: string
          playback_position?: number | null
          progress?: number | null
          updated_at?: string
          user_id: string
          video_duration?: number | null
        }
        Update: {
          completed?: boolean | null
          content_id?: string
          content_type?: string
          created_at?: string
          hidden_from_continue_watching?: boolean
          id?: string
          last_watched_at?: string
          playback_position?: number | null
          progress?: number | null
          updated_at?: string
          user_id?: string
          video_duration?: number | null
        }
        Relationships: []
      }
      watch_hour_config: {
        Row: {
          content_exclusions: string[]
          created_at: string
          daily_reward_limit: number | null
          daily_watch_minutes_limit: number | null
          eligible_access_methods: string[]
          eligible_content: string[]
          id: string
          monthly_reward_budget: number | null
          notes: NonNullable<Json>
          program_status: string
          reward_amount_kobo: number
          reward_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_exclusions?: string[]
          created_at?: string
          daily_reward_limit?: number | null
          daily_watch_minutes_limit?: number | null
          eligible_access_methods?: string[]
          eligible_content?: string[]
          id?: string
          monthly_reward_budget?: number | null
          notes?: NonNullable<Json>
          program_status?: string
          reward_amount_kobo?: number
          reward_minutes?: number
          updated_at?: string
        }
        Update: {
          content_exclusions?: string[]
          created_at?: string
          daily_reward_limit?: number | null
          daily_watch_minutes_limit?: number | null
          eligible_access_methods?: string[]
          eligible_content?: string[]
          id?: string
          monthly_reward_budget?: number | null
          notes?: NonNullable<Json>
          program_status?: string
          reward_amount_kobo?: number
          reward_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      watch_hour_reward_credits: {
        Row: {
          admin_id: string | null
          created_at: string
          credited_minutes: number
          id: string
          metadata: NonNullable<Json>
          reference: string
          remaining_minutes: number
          reward_amount_kobo: number
          reward_minutes: number
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_id?: string | null
          created_at?: string
          credited_minutes?: number
          id?: string
          metadata?: NonNullable<Json>
          reference: string
          remaining_minutes?: number
          reward_amount_kobo?: number
          reward_minutes?: number
          status?: string
          user_id: string
        }
        Update: {
          admin_id?: string | null
          created_at?: string
          credited_minutes?: number
          id?: string
          metadata?: NonNullable<Json>
          reference?: string
          remaining_minutes?: number
          reward_amount_kobo?: number
          reward_minutes?: number
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      watch_hour_sessions: {
        Row: {
          content_type: string
          created_at: string
          elapsed_seconds: number
          eligible_minutes: number
          ended_at: string | null
          entitlement_type: string
          episode_id: string | null
          episode_number: number | null
          id: string
          movie_id: string | null
          movie_title: string | null
          rental_reference: string | null
          reward_reference: string | null
          season_id: string | null
          season_number: number | null
          session_id: string
          started_at: string
          status: string
          tv_show_id: string | null
          tv_show_title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_type: string
          created_at?: string
          elapsed_seconds?: number
          eligible_minutes?: number
          ended_at?: string | null
          entitlement_type?: string
          episode_id?: string | null
          episode_number?: number | null
          id?: string
          movie_id?: string | null
          movie_title?: string | null
          rental_reference?: string | null
          reward_reference?: string | null
          season_id?: string | null
          season_number?: number | null
          session_id: string
          started_at?: string
          status?: string
          tv_show_id?: string | null
          tv_show_title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          content_type?: string
          created_at?: string
          elapsed_seconds?: number
          eligible_minutes?: number
          ended_at?: string | null
          entitlement_type?: string
          episode_id?: string | null
          episode_number?: number | null
          id?: string
          movie_id?: string | null
          movie_title?: string | null
          rental_reference?: string | null
          reward_reference?: string | null
          season_id?: string | null
          season_number?: number | null
          session_id?: string
          started_at?: string
          status?: string
          tv_show_id?: string | null
          tv_show_title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          event_id: string
          event_type: string
          payload: Json | null
          processed_at: string | null
          provider: string
          provider_event_id: string
        }
        ComputedFields: never
        Insert: {
          event_id?: string
          event_type: string
          payload?: Json | null
          processed_at?: string | null
          provider?: string
          provider_event_id: string
        }
        Update: {
          event_id?: string
          event_type?: string
          payload?: Json | null
          processed_at?: string | null
          provider?: string
          provider_event_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      creator_analytics_summary: {
        Row: {
          content_id: string | null
          content_type: string | null
          creator_profile_id: string | null
          rental_count: number | null
          total_revenue: number | null
        }
        ComputedFields: never
        Insert: {
          content_id?: string | null
          content_type?: string | null
          creator_profile_id?: string | null
          rental_count?: never
          total_revenue?: never
        }
        Update: {
          content_id?: string | null
          content_type?: string | null
          creator_profile_id?: string | null
          rental_count?: never
          total_revenue?: never
        }
        Relationships: [
          {
            foreignKeyName: "content_creators_creator_profile_id_fkey"
            columns: ["creator_profile_id"]
            isOneToOne: false
            referencedRelation: "creator_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_admin_rental_records: {
        Row: {
          access_id: string | null
          amount: number | null
          content_id: string | null
          content_title: string | null
          content_type: string | null
          created_at: string | null
          discount_amount: number | null
          expires_at: string | null
          intent_id: string | null
          paid_at: string | null
          payment_method: string | null
          payment_status:
            | Database["public"]["Enums"]["rental_intent_status"]
            | null
          paystack_reference: string | null
          provider_reference: string | null
          rental_status: string | null
          revoked_at: string | null
          unlock_push_sent_at: string | null
          user_email: string | null
          user_id: string | null
          user_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "rental_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      v_user_entitlements: {
        Row: {
          access_created_at: string | null
          access_id: string | null
          access_status:
            | Database["public"]["Enums"]["rental_intent_status"]
            | null
          content_id: string | null
          content_type: string | null
          expires_at: string | null
          intent_created_at: string | null
          intent_id: string | null
          intent_status:
            | Database["public"]["Enums"]["rental_intent_status"]
            | null
          last_updated_at: string | null
          payment_method: string | null
          revoked_at: string | null
          state: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      sync_content_geography: {
        Args: {
          p_content_id: string
          p_content_type: string
          p_territory_codes: string[]
        }
        Returns: undefined
      }
      attach_referral: {
        Args: { p_code: string; p_referred_id: string }
        Returns: undefined
      }
      backfill_watch_hours_from_history: {
        Args: { p_user_id: string }
        Returns: number
      }
      calculate_season_upgrade_price: {
        Args: { p_season_id: string; p_user_id: string }
        Returns: {
          eligible_spend: number
          full_price: number
          qualifies: boolean
          upgrade_price: number
        }[]
      }
      check_existing_rental: {
        Args: {
          p_content_id: string
          p_content_type: Database["public"]["Enums"]["content_type"]
          p_user_id: string
        }
        Returns: boolean
      }
      claim_reward_voucher: { Args: { p_voucher_id: string }; Returns: number }
      cleanup_expired_payments: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      credit_user_watch_hours: {
        Args: { p_admin_id?: string; p_reference?: string; p_user_id: string }
        Returns: Json
      }
      credit_wallet: {
        Args: {
          p_amount: number
          p_description?: string
          p_metadata?: Json
          p_payment_id?: string
          p_reference?: string
          p_type: string
          p_user_id?: string
          p_wallet_id: string
        }
        Returns: string
      }
      debit_wallet: {
        Args: {
          p_amount: number
          p_description?: string
          p_metadata?: Json
          p_payment_id?: string
          p_reference?: string
          p_type: string
          p_user_id?: string
          p_wallet_id: string
        }
        Returns: string
      }
      ensure_user_referral_code: {
        Args: { p_user_id: string }
        Returns: string
      }
      ensure_wallet_for_user: { Args: { p_user_id: string }; Returns: string }
      expire_canonical_rental_access: {
        Args: { p_skew_minutes?: number }
        Returns: number
      }
      expire_rentals: { Args: Record<PropertyKey, never>; Returns: number }
      fail_stale_paystack_rental_intents: {
        Args: { p_age_minutes?: number }
        Returns: number
      }
      get_creator_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      get_current_user_profile: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_my_referral_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_season_episode_count: {
        Args: { season_id_param: string }
        Returns: number
      }
      get_user_role: { Args: { p_user_id: string }; Returns: string }
      get_wallet_balance: { Args: { p_user_id: string }; Returns: number }
      grant_rental_access: {
        Args: {
          p_content_id: string
          p_content_type: string
          p_expires_at: string
          p_metadata?: Json
          p_rental_intent_id?: string
          p_rental_type: string
          p_source?: string
          p_user_id: string
        }
        Returns: string
      }
      grant_signup_bonus: { Args: { p_user_id: string }; Returns: string }
      has_active_rental_access: {
        Args: {
          p_content_id: string
          p_content_type: string
          p_user_id: string
        }
        Returns: {
          access_type: string
          expires_at: string
          has_access: boolean
          rental_access_id: string
        }[]
      }
      has_any_role: {
        Args: {
          _roles: Database["public"]["Enums"]["app_role"][]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      is_super_admin: { Args: { user_uuid: string }; Returns: boolean }
      log_finance_action: {
        Args: { p_action: string; p_details?: Json }
        Returns: string
      }
      map_content_to_creator: {
        Args: {
          p_content_id: string
          p_content_type: string
          p_creator_id: string
        }
        Returns: undefined
      }
      process_wallet_rental_payment: {
        Args: {
          p_content_id: string
          p_content_type: string
          p_discount_amount?: number
          p_expires_at: string
          p_final_price: number
          p_metadata?: Json
          p_provider_reference?: string
          p_referral_code?: string
          p_user_id: string
        }
        Returns: {
          discount_amount: number
          expires_at: string
          final_price: number
          rental_access_id: string
          rental_intent_id: string
          wallet_balance: number
        }[]
      }
      process_wallet_transaction: {
        Args: {
          p_amount: number
          p_description?: string
          p_metadata?: Json
          p_payment_id?: string
          p_type: string
          p_wallet_id: string
        }
        Returns: string
      }
      record_watch_hour_session: {
        Args: {
          p_content_type: string
          p_elapsed_seconds: number
          p_eligible_minutes: number
          p_entitlement_type?: string
          p_episode_id?: string
          p_episode_number?: number
          p_movie_id?: string
          p_movie_title?: string
          p_rental_reference?: string
          p_season_id?: string
          p_season_number?: number
          p_session_id: string
          p_tv_show_id?: string
          p_tv_show_title?: string
          p_user_id: string
        }
        Returns: string
      }
      reward_credit_wallet: {
        Args: {
          p_amount: number
          p_description: string
          p_metadata?: Json
          p_reference: string
          p_type: string
          p_user_id: string
        }
        Returns: string
      }
      sync_all_user_watch_hour_totals: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sync_user_watch_hour_totals: {
        Args: { p_user_id: string }
        Returns: {
          completed_reward_blocks: number
          credited_reward_minutes: number
          credited_reward_value_kobo: number
          last_watched_at: string | null
          pending_reward_minutes: number
          pending_reward_value_kobo: number
          remaining_minutes: number
          status: string
          total_eligible_minutes: number
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_watch_hour_totals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_user_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: Json
      }
      update_user_role_by_email: {
        Args: { _email: string; _role: Database["public"]["Enums"]["app_role"] }
        Returns: boolean
      }
      validate_wallet_funds: {
        Args: { p_required_amount: number; p_wallet_id: string }
        Returns: boolean
      }
      verify_playback_authorization: {
        Args: {
          p_episode_id?: string
          p_movie_id?: string
          p_season_id?: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role:
        | "user"
        | "admin"
        | "super_admin"
        | "support"
        | "sales"
        | "accounting"
        | "creator"
      content_status: "pending" | "approved" | "rejected"
      content_type: "movie" | "episode" | "season"
      enhanced_payment_status:
        | "initiated"
        | "pending"
        | "completed"
        | "failed"
        | "refunded"
        | "success"
      payment_status: "pending" | "completed" | "failed" | "refunded"
      producer_status: "pending" | "approved" | "rejected"
      promotion_type: "standard" | "promoted" | "coming_soon"
      rental_intent_status: "pending" | "paid" | "failed"
      rental_status: "active" | "expired"
      submission_status: "pending" | "under_review" | "approved" | "rejected"
      submission_type: "movie" | "tv_show"
      transaction_type: "rental" | "purchase" | "wallet_topup"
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
    Enums: {
      app_role: [
        "user",
        "admin",
        "super_admin",
        "support",
        "sales",
        "accounting",
        "creator",
      ],
      content_status: ["pending", "approved", "rejected"],
      content_type: ["movie", "episode", "season"],
      enhanced_payment_status: [
        "initiated",
        "pending",
        "completed",
        "failed",
        "refunded",
        "success",
      ],
      payment_status: ["pending", "completed", "failed", "refunded"],
      producer_status: ["pending", "approved", "rejected"],
      promotion_type: ["standard", "promoted", "coming_soon"],
      rental_intent_status: ["pending", "paid", "failed"],
      rental_status: ["active", "expired"],
      submission_status: ["pending", "under_review", "approved", "rejected"],
      submission_type: ["movie", "tv_show"],
      transaction_type: ["rental", "purchase", "wallet_topup"],
    },
  },
} as const
