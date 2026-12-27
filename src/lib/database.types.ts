
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "answer_imports": {
                  Row: {
                    "created_at": string,"created_by": string,"file_hash": string,"file_name": string,"id": string,"organisation_id": string,"programme_id": string,"replaced_count": number,"score_count": number,"value_count": number,"wave_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"file_hash": string,"file_name": string,"id"?: string,"organisation_id": string,"programme_id": string,"replaced_count": number,"score_count": number,"value_count": number,"wave_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"file_hash"?: string,"file_name"?: string,"id"?: string,"organisation_id"?: string,"programme_id"?: string,"replaced_count"?: number,"score_count"?: number,"value_count"?: number,"wave_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "answer_imports_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "answer_imports_organisation_id_programme_id_wave_id_fkey"
      columns: ["organisation_id","programme_id","wave_id"]
isOneToOne: false
      referencedRelation: "programme_waves"
      referencedColumns: ["organisation_id","programme_id","id"]
    }
                  ]
                },"assessment_items": {
                  Row: {
                    "assessment_id": string,"instrument_version_id": string,"item_id": string,"organisation_id": string,"state": Database["public"]['Enums']["value_state"],"value": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assessment_id": string,"instrument_version_id": string,"item_id": string,"organisation_id": string,"state"?: Database["public"]['Enums']["value_state"],"value"?: number | null
                  }
                  Update: {
                    "assessment_id"?: string,"instrument_version_id"?: string,"item_id"?: string,"organisation_id"?: string,"state"?: Database["public"]['Enums']["value_state"],"value"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "assessment_items_instrument_version_id_assessment_id_fkey"
      columns: ["instrument_version_id","assessment_id"]
isOneToOne: false
      referencedRelation: "assessments"
      referencedColumns: ["instrument_version_id","id"]
    },{
      foreignKeyName: "assessment_items_instrument_version_id_item_id_fkey"
      columns: ["instrument_version_id","item_id"]
isOneToOne: false
      referencedRelation: "instrument_items"
      referencedColumns: ["instrument_version_id","id"]
    },{
      foreignKeyName: "assessment_items_organisation_id_assessment_id_fkey"
      columns: ["organisation_id","assessment_id"]
isOneToOne: false
      referencedRelation: "assessments"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"assessments": {
                  Row: {
                    "assessed_on": string,"correction_reason": string | null,"enrolment_id": string,"finalised_at": string | null,"id": string,"instrument_version_id": string,"organisation_id": string,"programme_id": string,"recorded_at": string,"recorded_by": string,"revision": number,"state": Database["public"]['Enums']["value_state"],"status": Database["public"]['Enums']["assessment_status"],"supersedes_id": string | null,"total_score": number | null,"wave_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assessed_on": string,"correction_reason"?: string | null,"enrolment_id": string,"finalised_at"?: string | null,"id"?: string,"instrument_version_id": string,"organisation_id": string,"programme_id": string,"recorded_at"?: string,"recorded_by": string,"revision"?: number,"state"?: Database["public"]['Enums']["value_state"],"status"?: Database["public"]['Enums']["assessment_status"],"supersedes_id"?: string | null,"total_score"?: number | null,"wave_id": string
                  }
                  Update: {
                    "assessed_on"?: string,"correction_reason"?: string | null,"enrolment_id"?: string,"finalised_at"?: string | null,"id"?: string,"instrument_version_id"?: string,"organisation_id"?: string,"programme_id"?: string,"recorded_at"?: string,"recorded_by"?: string,"revision"?: number,"state"?: Database["public"]['Enums']["value_state"],"status"?: Database["public"]['Enums']["assessment_status"],"supersedes_id"?: string | null,"total_score"?: number | null,"wave_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assessments_organisation_id_instrument_version_id_fkey"
      columns: ["organisation_id","instrument_version_id"]
isOneToOne: false
      referencedRelation: "instrument_versions"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "assessments_organisation_id_programme_id_enrolment_id_fkey"
      columns: ["organisation_id","programme_id","enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "assessments_organisation_id_programme_id_wave_id_fkey"
      columns: ["organisation_id","programme_id","wave_id"]
isOneToOne: false
      referencedRelation: "programme_waves"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "assessments_organisation_id_supersedes_id_fkey"
      columns: ["organisation_id","supersedes_id"]
isOneToOne: false
      referencedRelation: "assessments"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "assessments_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"attendance": {
                  Row: {
                    "created_at": string,"enrolment_id": string,"id": string,"marked_at": string | null,"marked_by": string | null,"organisation_id": string,"programme_id": string,"session_id": string,"status": Database["public"]['Enums']["attendance_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enrolment_id": string,"id"?: string,"marked_at"?: string | null,"marked_by"?: string | null,"organisation_id": string,"programme_id": string,"session_id": string,"status"?: Database["public"]['Enums']["attendance_status"]
                  }
                  Update: {
                    "created_at"?: string,"enrolment_id"?: string,"id"?: string,"marked_at"?: string | null,"marked_by"?: string | null,"organisation_id"?: string,"programme_id"?: string,"session_id"?: string,"status"?: Database["public"]['Enums']["attendance_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_marked_by_fkey"
      columns: ["marked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "attendance_organisation_id_programme_id_enrolment_id_fkey"
      columns: ["organisation_id","programme_id","enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "attendance_organisation_id_programme_id_session_id_fkey"
      columns: ["organisation_id","programme_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["organisation_id","programme_id","id"]
    }
                  ]
                },"audit_events": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"entity": string,"entity_id": string | null,"id": number,"organisation_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity": string,"entity_id"?: string | null,"id"?: never,"organisation_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity"?: string,"entity_id"?: string | null,"id"?: never,"organisation_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_events_organisation_id_fkey"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"coaching_notes": {
                  Row: {
                    "author_id": string,"created_at": string,"enrolment_id": string,"id": string,"note": string,"organisation_id": string,"programme_id": string,"session_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string,"created_at"?: string,"enrolment_id": string,"id"?: string,"note": string,"organisation_id": string,"programme_id": string,"session_id": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string,"created_at"?: string,"enrolment_id"?: string,"id"?: string,"note"?: string,"organisation_id"?: string,"programme_id"?: string,"session_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coaching_notes_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "coaching_notes_organisation_id_programme_id_enrolment_id_fkey"
      columns: ["organisation_id","programme_id","enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "coaching_notes_organisation_id_programme_id_session_id_fkey"
      columns: ["organisation_id","programme_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["organisation_id","programme_id","id"]
    }
                  ]
                },"cohort_coaches": {
                  Row: {
                    "assigned_at": string,"cohort_id": string,"organisation_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_at"?: string,"cohort_id": string,"organisation_id": string,"user_id": string
                  }
                  Update: {
                    "assigned_at"?: string,"cohort_id"?: string,"organisation_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cohort_coaches_organisation_id_cohort_id_fkey"
      columns: ["organisation_id","cohort_id"]
isOneToOne: false
      referencedRelation: "cohorts"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "cohort_coaches_organisation_id_user_id_fkey"
      columns: ["organisation_id","user_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["organisation_id","user_id"]
    }
                  ]
                },"cohorts": {
                  Row: {
                    "archived_at": string | null,"code": string,"created_at": string,"ends_on": string,"id": string,"name": string,"organisation_id": string,"programme_id": string,"starts_on": string,"target_enrolment": number | null,"updated_at": string,"venue": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"code": string,"created_at"?: string,"ends_on": string,"id"?: string,"name": string,"organisation_id": string,"programme_id": string,"starts_on": string,"target_enrolment"?: number | null,"updated_at"?: string,"venue"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"code"?: string,"created_at"?: string,"ends_on"?: string,"id"?: string,"name"?: string,"organisation_id"?: string,"programme_id"?: string,"starts_on"?: string,"target_enrolment"?: number | null,"updated_at"?: string,"venue"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cohorts_organisation_id_programme_id_fkey"
      columns: ["organisation_id","programme_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"consent_notices": {
                  Row: {
                    "body_en": string,"body_ms": string,"id": string,"organisation_id": string,"published_at": string,"published_by": string | null,"purpose": Database["public"]['Enums']["consent_purpose"],"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "body_en": string,"body_ms": string,"id"?: string,"organisation_id": string,"published_at"?: string,"published_by"?: string | null,"purpose": Database["public"]['Enums']["consent_purpose"],"version": number
                  }
                  Update: {
                    "body_en"?: string,"body_ms"?: string,"id"?: string,"organisation_id"?: string,"published_at"?: string,"published_by"?: string | null,"purpose"?: Database["public"]['Enums']["consent_purpose"],"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_notices_organisation_id_fkey"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consent_notices_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"consent_records": {
                  Row: {
                    "created_at": string,"id": string,"method": string,"note": string | null,"notice_id": string,"organisation_id": string,"participant_id": string,"purpose": Database["public"]['Enums']["consent_purpose"],"recorded_by": string,"recorded_on": string,"seq": number,"status": Database["public"]['Enums']["consent_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"method"?: string,"note"?: string | null,"notice_id": string,"organisation_id": string,"participant_id": string,"purpose": Database["public"]['Enums']["consent_purpose"],"recorded_by": string,"recorded_on": string,"seq"?: never,"status": Database["public"]['Enums']["consent_status"]
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"method"?: string,"note"?: string | null,"notice_id"?: string,"organisation_id"?: string,"participant_id"?: string,"purpose"?: Database["public"]['Enums']["consent_purpose"],"recorded_by"?: string,"recorded_on"?: string,"seq"?: never,"status"?: Database["public"]['Enums']["consent_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_records_organisation_id_participant_id_fkey"
      columns: ["organisation_id","participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "consent_records_organisation_id_purpose_notice_id_fkey"
      columns: ["organisation_id","purpose","notice_id"]
isOneToOne: false
      referencedRelation: "consent_notices"
      referencedColumns: ["organisation_id","purpose","id"]
    },{
      foreignKeyName: "consent_records_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"enrolment_transfers": {
                  Row: {
                    "created_at": string,"enrolment_id": string,"from_cohort_id": string,"id": string,"organisation_id": string,"programme_id": string,"reason": string,"to_cohort_id": string,"transferred_by": string,"transferred_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enrolment_id": string,"from_cohort_id": string,"id"?: string,"organisation_id": string,"programme_id": string,"reason": string,"to_cohort_id": string,"transferred_by": string,"transferred_on"?: string
                  }
                  Update: {
                    "created_at"?: string,"enrolment_id"?: string,"from_cohort_id"?: string,"id"?: string,"organisation_id"?: string,"programme_id"?: string,"reason"?: string,"to_cohort_id"?: string,"transferred_by"?: string,"transferred_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "enrolment_transfers_organisation_id_programme_id_enrolment_fkey"
      columns: ["organisation_id","programme_id","enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "enrolment_transfers_organisation_id_programme_id_from_coho_fkey"
      columns: ["organisation_id","programme_id","from_cohort_id"]
isOneToOne: false
      referencedRelation: "cohorts"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "enrolment_transfers_organisation_id_programme_id_to_cohort_fkey"
      columns: ["organisation_id","programme_id","to_cohort_id"]
isOneToOne: false
      referencedRelation: "cohorts"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "enrolment_transfers_transferred_by_fkey"
      columns: ["transferred_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"enrolments": {
                  Row: {
                    "cohort_id": string,"created_at": string,"created_by": string,"end_reason": string | null,"ended_on": string | null,"enrolled_on": string,"export_code": string,"id": string,"organisation_id": string,"participant_id": string,"programme_id": string,"status": Database["public"]['Enums']["enrolment_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cohort_id": string,"created_at"?: string,"created_by"?: string,"end_reason"?: string | null,"ended_on"?: string | null,"enrolled_on"?: string,"export_code": string,"id"?: string,"organisation_id": string,"participant_id": string,"programme_id": string,"status"?: Database["public"]['Enums']["enrolment_status"],"updated_at"?: string
                  }
                  Update: {
                    "cohort_id"?: string,"created_at"?: string,"created_by"?: string,"end_reason"?: string | null,"ended_on"?: string | null,"enrolled_on"?: string,"export_code"?: string,"id"?: string,"organisation_id"?: string,"participant_id"?: string,"programme_id"?: string,"status"?: Database["public"]['Enums']["enrolment_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "enrolments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "enrolments_organisation_id_participant_id_fkey"
      columns: ["organisation_id","participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "enrolments_organisation_id_programme_id_cohort_id_fkey"
      columns: ["organisation_id","programme_id","cohort_id"]
isOneToOne: false
      referencedRelation: "cohorts"
      referencedColumns: ["organisation_id","programme_id","id"]
    }
                  ]
                },"export_log": {
                  Row: {
                    "exported_at": string,"exported_by": string,"file_hash": string,"filters": NonNullable<Json>,"flagged_at": string | null,"formula_version": string,"id": string,"language": Database["public"]['Enums']["language_code"],"layout": string,"needs_review": boolean,"organisation_id": string,"participant_count": number,"programme_id": string,"purpose": Database["public"]['Enums']["export_purpose"],"resolution_note": string | null,"resolved_at": string | null,"resolved_by": string | null,"row_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "exported_at"?: string,"exported_by": string,"file_hash": string,"filters"?: NonNullable<Json>,"flagged_at"?: string | null,"formula_version": string,"id"?: string,"language": Database["public"]['Enums']["language_code"],"layout": string,"needs_review"?: boolean,"organisation_id": string,"participant_count": number,"programme_id": string,"purpose": Database["public"]['Enums']["export_purpose"],"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"row_count": number
                  }
                  Update: {
                    "exported_at"?: string,"exported_by"?: string,"file_hash"?: string,"filters"?: NonNullable<Json>,"flagged_at"?: string | null,"formula_version"?: string,"id"?: string,"language"?: Database["public"]['Enums']["language_code"],"layout"?: string,"needs_review"?: boolean,"organisation_id"?: string,"participant_count"?: number,"programme_id"?: string,"purpose"?: Database["public"]['Enums']["export_purpose"],"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"row_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "export_log_exported_by_fkey"
      columns: ["exported_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "export_log_organisation_id_programme_id_fkey"
      columns: ["organisation_id","programme_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "export_log_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"export_members": {
                  Row: {
                    "enrolment_id": string,"export_id": string,"organisation_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enrolment_id": string,"export_id": string,"organisation_id": string
                  }
                  Update: {
                    "enrolment_id"?: string,"export_id"?: string,"organisation_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "export_members_organisation_id_enrolment_id_fkey"
      columns: ["organisation_id","enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "export_members_organisation_id_export_id_fkey"
      columns: ["organisation_id","export_id"]
isOneToOne: false
      referencedRelation: "export_log"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"follow_ups": {
                  Row: {
                    "action_agreed": string,"assigned_to": string,"challenge": string,"completed_at": string | null,"completed_by": string | null,"created_at": string,"created_by": string,"due_on": string,"enrolment_id": string,"evidence_ref": string | null,"id": string,"organisation_id": string,"previous_id": string | null,"programme_id": string,"progress": string | null,"responsible": Database["public"]['Enums']["responsible_party"],"result": string | null,"session_id": string | null,"status": Database["public"]['Enums']["follow_up_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action_agreed": string,"assigned_to": string,"challenge": string,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string,"due_on": string,"enrolment_id": string,"evidence_ref"?: string | null,"id"?: string,"organisation_id": string,"previous_id"?: string | null,"programme_id": string,"progress"?: string | null,"responsible"?: Database["public"]['Enums']["responsible_party"],"result"?: string | null,"session_id"?: string | null,"status"?: Database["public"]['Enums']["follow_up_status"],"updated_at"?: string
                  }
                  Update: {
                    "action_agreed"?: string,"assigned_to"?: string,"challenge"?: string,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string,"due_on"?: string,"enrolment_id"?: string,"evidence_ref"?: string | null,"id"?: string,"organisation_id"?: string,"previous_id"?: string | null,"programme_id"?: string,"progress"?: string | null,"responsible"?: Database["public"]['Enums']["responsible_party"],"result"?: string | null,"session_id"?: string | null,"status"?: Database["public"]['Enums']["follow_up_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "follow_ups_completed_by_fkey"
      columns: ["completed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "follow_ups_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "follow_ups_organisation_id_assigned_to_fkey"
      columns: ["organisation_id","assigned_to"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["organisation_id","user_id"]
    },{
      foreignKeyName: "follow_ups_organisation_id_previous_id_fkey"
      columns: ["organisation_id","previous_id"]
isOneToOne: false
      referencedRelation: "follow_ups"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "follow_ups_organisation_id_programme_id_enrolment_id_fkey"
      columns: ["organisation_id","programme_id","enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "follow_ups_organisation_id_programme_id_session_id_fkey"
      columns: ["organisation_id","programme_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["organisation_id","programme_id","id"]
    }
                  ]
                },"import_batches": {
                  Row: {
                    "cohort_id": string,"committed_at": string | null,"created_at": string,"created_by": string,"created_count": number,"error_count": number,"file_hash": string,"file_name": string,"id": string,"linked_count": number,"mapping": NonNullable<Json>,"organisation_id": string,"programme_id": string,"skipped_count": number,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cohort_id": string,"committed_at"?: string | null,"created_at"?: string,"created_by": string,"created_count"?: number,"error_count"?: number,"file_hash": string,"file_name": string,"id"?: string,"linked_count"?: number,"mapping": NonNullable<Json>,"organisation_id": string,"programme_id": string,"skipped_count"?: number,"status"?: string
                  }
                  Update: {
                    "cohort_id"?: string,"committed_at"?: string | null,"created_at"?: string,"created_by"?: string,"created_count"?: number,"error_count"?: number,"file_hash"?: string,"file_name"?: string,"id"?: string,"linked_count"?: number,"mapping"?: NonNullable<Json>,"organisation_id"?: string,"programme_id"?: string,"skipped_count"?: number,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_batches_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "import_batches_organisation_id_programme_id_cohort_id_fkey"
      columns: ["organisation_id","programme_id","cohort_id"]
isOneToOne: false
      referencedRelation: "cohorts"
      referencedColumns: ["organisation_id","programme_id","id"]
    }
                  ]
                },"import_rows": {
                  Row: {
                    "batch_id": string,"data": Json | null,"decision": string | null,"duplicate_kind": string | null,"errors": NonNullable<Json>,"fingerprint": string,"id": string,"matched_participant_id": string | null,"matched_row": number | null,"organisation_id": string,"outcome": string | null,"programme_id": string,"result_enrolment_id": string | null,"row_number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"data"?: Json | null,"decision"?: string | null,"duplicate_kind"?: string | null,"errors"?: NonNullable<Json>,"fingerprint": string,"id"?: string,"matched_participant_id"?: string | null,"matched_row"?: number | null,"organisation_id": string,"outcome"?: string | null,"programme_id": string,"result_enrolment_id"?: string | null,"row_number": number
                  }
                  Update: {
                    "batch_id"?: string,"data"?: Json | null,"decision"?: string | null,"duplicate_kind"?: string | null,"errors"?: NonNullable<Json>,"fingerprint"?: string,"id"?: string,"matched_participant_id"?: string | null,"matched_row"?: number | null,"organisation_id"?: string,"outcome"?: string | null,"programme_id"?: string,"result_enrolment_id"?: string | null,"row_number"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_rows_organisation_id_batch_id_fkey"
      columns: ["organisation_id","batch_id"]
isOneToOne: false
      referencedRelation: "import_batches"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "import_rows_organisation_id_matched_participant_id_fkey"
      columns: ["organisation_id","matched_participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "import_rows_organisation_id_result_enrolment_id_fkey"
      columns: ["organisation_id","result_enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"instrument_items": {
                  Row: {
                    "id": string,"instrument_version_id": string,"is_required": boolean,"organisation_id": string,"position": number,"text_en": string,"text_ms": string,"value_max": number,"value_min": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"instrument_version_id": string,"is_required"?: boolean,"organisation_id": string,"position": number,"text_en": string,"text_ms": string,"value_max"?: number,"value_min"?: number
                  }
                  Update: {
                    "id"?: string,"instrument_version_id"?: string,"is_required"?: boolean,"organisation_id"?: string,"position"?: number,"text_en"?: string,"text_ms"?: string,"value_max"?: number,"value_min"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "instrument_items_organisation_id_instrument_version_id_fkey"
      columns: ["organisation_id","instrument_version_id"]
isOneToOne: false
      referencedRelation: "instrument_versions"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"instrument_versions": {
                  Row: {
                    "created_at": string,"direction": Database["public"]['Enums']["score_direction"],"id": string,"instrument_id": string,"organisation_id": string,"published_at": string | null,"score_max": number,"score_min": number,"scoring": Database["public"]['Enums']["scoring_method"],"status": Database["public"]['Enums']["version_status"],"unit_en": string,"unit_ms": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"direction"?: Database["public"]['Enums']["score_direction"],"id"?: string,"instrument_id": string,"organisation_id": string,"published_at"?: string | null,"score_max"?: number,"score_min"?: number,"scoring"?: Database["public"]['Enums']["scoring_method"],"status"?: Database["public"]['Enums']["version_status"],"unit_en"?: string,"unit_ms"?: string,"version": number
                  }
                  Update: {
                    "created_at"?: string,"direction"?: Database["public"]['Enums']["score_direction"],"id"?: string,"instrument_id"?: string,"organisation_id"?: string,"published_at"?: string | null,"score_max"?: number,"score_min"?: number,"scoring"?: Database["public"]['Enums']["scoring_method"],"status"?: Database["public"]['Enums']["version_status"],"unit_en"?: string,"unit_ms"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "instrument_versions_organisation_id_instrument_id_fkey"
      columns: ["organisation_id","instrument_id"]
isOneToOne: false
      referencedRelation: "instruments"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"instruments": {
                  Row: {
                    "code": string,"created_at": string,"id": string,"name_en": string,"name_ms": string,"organisation_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"id"?: string,"name_en": string,"name_ms": string,"organisation_id": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"id"?: string,"name_en"?: string,"name_ms"?: string,"organisation_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "instruments_organisation_id_fkey"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string,"organisation_id": string,"revoked_at": string | null,"role": Database["public"]['Enums']["member_role"],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email": string,"expires_at": string,"id"?: string,"invited_by": string,"organisation_id": string,"revoked_at"?: string | null,"role": Database["public"]['Enums']["member_role"],"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string,"organisation_id"?: string,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "invitations_organisation_id_fkey"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"id": string,"organisation_id": string,"role": Database["public"]['Enums']["member_role"],"status": Database["public"]['Enums']["member_status"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"organisation_id": string,"role": Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["member_status"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"organisation_id"?: string,"role"?: Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["member_status"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_organisation_id_fkey"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"organisations": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"default_language": Database["public"]['Enums']["language_code"],"id": string,"is_synthetic": boolean,"location_options": (string)[],"min_group_size": number,"name": string,"participant_code_prefix": string,"record_reading": boolean,"retention_months": number,"second_approver": boolean,"slug": string,"two_step_for": Database["public"]['Enums']["two_step_scope"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"default_language"?: Database["public"]['Enums']["language_code"],"id"?: string,"is_synthetic"?: boolean,"location_options"?: (string)[],"min_group_size"?: number,"name": string,"participant_code_prefix"?: string,"record_reading"?: boolean,"retention_months"?: number,"second_approver"?: boolean,"slug": string,"two_step_for"?: Database["public"]['Enums']["two_step_scope"],"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"default_language"?: Database["public"]['Enums']["language_code"],"id"?: string,"is_synthetic"?: boolean,"location_options"?: (string)[],"min_group_size"?: number,"name"?: string,"participant_code_prefix"?: string,"record_reading"?: boolean,"retention_months"?: number,"second_approver"?: boolean,"slug"?: string,"two_step_for"?: Database["public"]['Enums']["two_step_scope"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"outcome_indicators": {
                  Row: {
                    "code": string,"direction": Database["public"]['Enums']["score_direction"],"id": string,"is_active": boolean,"label_en": string,"label_ms": string,"needs_month": boolean,"options": NonNullable<Json>,"organisation_id": string,"position": number,"unit": string,"value_max": number | null,"value_min": number | null,"value_type": Database["public"]['Enums']["indicator_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"direction"?: Database["public"]['Enums']["score_direction"],"id"?: string,"is_active"?: boolean,"label_en": string,"label_ms": string,"needs_month"?: boolean,"options"?: NonNullable<Json>,"organisation_id": string,"position"?: number,"unit": string,"value_max"?: number | null,"value_min"?: number | null,"value_type": Database["public"]['Enums']["indicator_type"]
                  }
                  Update: {
                    "code"?: string,"direction"?: Database["public"]['Enums']["score_direction"],"id"?: string,"is_active"?: boolean,"label_en"?: string,"label_ms"?: string,"needs_month"?: boolean,"options"?: NonNullable<Json>,"organisation_id"?: string,"position"?: number,"unit"?: string,"value_max"?: number | null,"value_min"?: number | null,"value_type"?: Database["public"]['Enums']["indicator_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "outcome_indicators_organisation_id_fkey"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"outcome_records": {
                  Row: {
                    "asked_on": string | null,"codes": (string)[] | null,"correction_reason": string | null,"enrolment_id": string,"evidence_note": string | null,"id": string,"indicator_id": string,"is_current": boolean,"organisation_id": string,"programme_id": string,"recorded_at": string,"recorded_by": string,"reference_month": string | null,"revision": number,"source": Database["public"]['Enums']["value_source"] | null,"state": Database["public"]['Enums']["value_state"],"supersedes_id": string | null,"unit": string,"value": number | null,"wave_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asked_on"?: string | null,"codes"?: (string)[] | null,"correction_reason"?: string | null,"enrolment_id": string,"evidence_note"?: string | null,"id"?: string,"indicator_id": string,"is_current"?: boolean,"organisation_id": string,"programme_id": string,"recorded_at"?: string,"recorded_by": string,"reference_month"?: string | null,"revision"?: number,"source"?: Database["public"]['Enums']["value_source"] | null,"state"?: Database["public"]['Enums']["value_state"],"supersedes_id"?: string | null,"unit": string,"value"?: number | null,"wave_id": string
                  }
                  Update: {
                    "asked_on"?: string | null,"codes"?: (string)[] | null,"correction_reason"?: string | null,"enrolment_id"?: string,"evidence_note"?: string | null,"id"?: string,"indicator_id"?: string,"is_current"?: boolean,"organisation_id"?: string,"programme_id"?: string,"recorded_at"?: string,"recorded_by"?: string,"reference_month"?: string | null,"revision"?: number,"source"?: Database["public"]['Enums']["value_source"] | null,"state"?: Database["public"]['Enums']["value_state"],"supersedes_id"?: string | null,"unit"?: string,"value"?: number | null,"wave_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outcome_records_organisation_id_indicator_id_fkey"
      columns: ["organisation_id","indicator_id"]
isOneToOne: false
      referencedRelation: "outcome_indicators"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "outcome_records_organisation_id_programme_id_enrolment_id_fkey"
      columns: ["organisation_id","programme_id","enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "outcome_records_organisation_id_programme_id_wave_id_fkey"
      columns: ["organisation_id","programme_id","wave_id"]
isOneToOne: false
      referencedRelation: "programme_waves"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "outcome_records_organisation_id_supersedes_id_fkey"
      columns: ["organisation_id","supersedes_id"]
isOneToOne: false
      referencedRelation: "outcome_records"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "outcome_records_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"participant_contacts": {
                  Row: {
                    "organisation_id": string,"participant_id": string,"phone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "organisation_id": string,"participant_id": string,"phone": string,"updated_at"?: string
                  }
                  Update: {
                    "organisation_id"?: string,"participant_id"?: string,"phone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "participant_contacts_organisation_id_participant_id_fkey"
      columns: ["organisation_id","participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"participant_identities": {
                  Row: {
                    "full_name": string,"name_key": string | null,"organisation_id": string,"participant_id": string,"registration_ref": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "full_name": string,"name_key"?: never,"organisation_id": string,"participant_id": string,"registration_ref"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "full_name"?: string,"name_key"?: never,"organisation_id"?: string,"participant_id"?: string,"registration_ref"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "participant_identities_organisation_id_participant_id_fkey"
      columns: ["organisation_id","participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"participants": {
                  Row: {
                    "age_band": string | null,"anonymised_at": string | null,"business_sector": string | null,"business_stage": string | null,"code": string,"created_at": string,"created_by": string,"district": string | null,"id": string,"organisation_id": string,"preferred_language": Database["public"]['Enums']["language_code"] | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "age_band"?: string | null,"anonymised_at"?: string | null,"business_sector"?: string | null,"business_stage"?: string | null,"code": string,"created_at"?: string,"created_by"?: string,"district"?: string | null,"id"?: string,"organisation_id": string,"preferred_language"?: Database["public"]['Enums']["language_code"] | null,"updated_at"?: string
                  }
                  Update: {
                    "age_band"?: string | null,"anonymised_at"?: string | null,"business_sector"?: string | null,"business_stage"?: string | null,"code"?: string,"created_at"?: string,"created_by"?: string,"district"?: string | null,"id"?: string,"organisation_id"?: string,"preferred_language"?: Database["public"]['Enums']["language_code"] | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "participants_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "participants_organisation_id_fkey"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_admins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"preferred_language": Database["public"]['Enums']["language_code"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"preferred_language"?: Database["public"]['Enums']["language_code"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"preferred_language"?: Database["public"]['Enums']["language_code"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"programme_managers": {
                  Row: {
                    "assigned_at": string,"organisation_id": string,"programme_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_at"?: string,"organisation_id": string,"programme_id": string,"user_id": string
                  }
                  Update: {
                    "assigned_at"?: string,"organisation_id"?: string,"programme_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programme_managers_organisation_id_programme_id_fkey"
      columns: ["organisation_id","programme_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "programme_managers_organisation_id_user_id_fkey"
      columns: ["organisation_id","user_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["organisation_id","user_id"]
    }
                  ]
                },"programme_targets": {
                  Row: {
                    "goal_share": number | null,"id": string,"label_en": string,"label_ms": string,"measure": Database["public"]['Enums']["target_measure"],"operator": Database["public"]['Enums']["target_operator"],"organisation_id": string,"position": number,"programme_id": string,"threshold": number
                  }
                  ComputedFields: never
                  Insert: {
                    "goal_share"?: number | null,"id"?: string,"label_en": string,"label_ms": string,"measure"?: Database["public"]['Enums']["target_measure"],"operator": Database["public"]['Enums']["target_operator"],"organisation_id": string,"position"?: number,"programme_id": string,"threshold": number
                  }
                  Update: {
                    "goal_share"?: number | null,"id"?: string,"label_en"?: string,"label_ms"?: string,"measure"?: Database["public"]['Enums']["target_measure"],"operator"?: Database["public"]['Enums']["target_operator"],"organisation_id"?: string,"position"?: number,"programme_id"?: string,"threshold"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "programme_targets_organisation_id_programme_id_fkey"
      columns: ["organisation_id","programme_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"programme_waves": {
                  Row: {
                    "code": string,"day_offset": number,"id": string,"is_active": boolean,"kind": Database["public"]['Enums']["wave_kind"],"label_en": string,"label_ms": string,"organisation_id": string,"position": number,"programme_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"day_offset"?: number,"id"?: string,"is_active"?: boolean,"kind": Database["public"]['Enums']["wave_kind"],"label_en": string,"label_ms": string,"organisation_id": string,"position": number,"programme_id": string
                  }
                  Update: {
                    "code"?: string,"day_offset"?: number,"id"?: string,"is_active"?: boolean,"kind"?: Database["public"]['Enums']["wave_kind"],"label_en"?: string,"label_ms"?: string,"organisation_id"?: string,"position"?: number,"programme_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programme_waves_organisation_id_programme_id_fkey"
      columns: ["organisation_id","programme_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"programmes": {
                  Row: {
                    "archived_at": string | null,"code": string,"created_at": string,"created_by": string,"ends_on": string,"funder_name": string | null,"id": string,"instrument_id": string | null,"location": string | null,"name": string,"objectives": string | null,"organisation_id": string,"owner_id": string,"starts_on": string,"target_enrolment": number | null,"updated_at": string,"venue": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"code": string,"created_at"?: string,"created_by"?: string,"ends_on": string,"funder_name"?: string | null,"id"?: string,"instrument_id"?: string | null,"location"?: string | null,"name": string,"objectives"?: string | null,"organisation_id": string,"owner_id": string,"starts_on": string,"target_enrolment"?: number | null,"updated_at"?: string,"venue"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"code"?: string,"created_at"?: string,"created_by"?: string,"ends_on"?: string,"funder_name"?: string | null,"id"?: string,"instrument_id"?: string | null,"location"?: string | null,"name"?: string,"objectives"?: string | null,"organisation_id"?: string,"owner_id"?: string,"starts_on"?: string,"target_enrolment"?: number | null,"updated_at"?: string,"venue"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "programmes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "programmes_organisation_id_fkey"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programmes_organisation_id_instrument_id_fkey"
      columns: ["organisation_id","instrument_id"]
isOneToOne: false
      referencedRelation: "instruments"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "programmes_organisation_id_owner_id_fkey"
      columns: ["organisation_id","owner_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["organisation_id","user_id"]
    }
                  ]
                },"reading_log": {
                  Row: {
                    "organisation_id": string,"participant_id": string,"read_on": string,"reader_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "organisation_id": string,"participant_id": string,"read_on": string,"reader_id": string
                  }
                  Update: {
                    "organisation_id"?: string,"participant_id"?: string,"read_on"?: string,"reader_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reading_log_organisation_id_participant_id_fkey"
      columns: ["organisation_id","participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "reading_log_organisation_id_reader_id_fkey"
      columns: ["organisation_id","reader_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["organisation_id","user_id"]
    }
                  ]
                },"report_members": {
                  Row: {
                    "enrolment_id": string,"is_matched": boolean,"organisation_id": string,"report_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enrolment_id": string,"is_matched": boolean,"organisation_id": string,"report_id": string
                  }
                  Update: {
                    "enrolment_id"?: string,"is_matched"?: boolean,"organisation_id"?: string,"report_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_members_organisation_id_enrolment_id_fkey"
      columns: ["organisation_id","enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "report_members_organisation_id_report_id_fkey"
      columns: ["organisation_id","report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"report_publications": {
                  Row: {
                    "approved_at": string,"content": NonNullable<Json>,"formula_version": string,"language": Database["public"]['Enums']["language_code"],"min_group_size": number,"organisation_id": string,"report_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at": string,"content": NonNullable<Json>,"formula_version": string,"language": Database["public"]['Enums']["language_code"],"min_group_size": number,"organisation_id": string,"report_id": string
                  }
                  Update: {
                    "approved_at"?: string,"content"?: NonNullable<Json>,"formula_version"?: string,"language"?: Database["public"]['Enums']["language_code"],"min_group_size"?: number,"organisation_id"?: string,"report_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_publications_organisation_id_report_id_fkey"
      columns: ["organisation_id","report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"report_shares": {
                  Row: {
                    "id": string,"organisation_id": string,"report_id": string,"revoked_at": string | null,"shared_at": string,"shared_by": string,"viewer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"organisation_id": string,"report_id": string,"revoked_at"?: string | null,"shared_at"?: string,"shared_by": string,"viewer_id": string
                  }
                  Update: {
                    "id"?: string,"organisation_id"?: string,"report_id"?: string,"revoked_at"?: string | null,"shared_at"?: string,"shared_by"?: string,"viewer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_shares_organisation_id_report_id_fkey"
      columns: ["organisation_id","report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "report_shares_organisation_id_viewer_id_fkey"
      columns: ["organisation_id","viewer_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["organisation_id","user_id"]
    },{
      foreignKeyName: "report_shares_shared_by_fkey"
      columns: ["shared_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"report_snapshots": {
                  Row: {
                    "approved_at": string,"approved_by": string,"content": NonNullable<Json>,"content_hash": string,"filters": NonNullable<Json>,"formula_version": string,"language": Database["public"]['Enums']["language_code"],"organisation_id": string,"report_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at": string,"approved_by": string,"content": NonNullable<Json>,"content_hash": string,"filters": NonNullable<Json>,"formula_version": string,"language": Database["public"]['Enums']["language_code"],"organisation_id": string,"report_id": string
                  }
                  Update: {
                    "approved_at"?: string,"approved_by"?: string,"content"?: NonNullable<Json>,"content_hash"?: string,"filters"?: NonNullable<Json>,"formula_version"?: string,"language"?: Database["public"]['Enums']["language_code"],"organisation_id"?: string,"report_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_snapshots_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "report_snapshots_organisation_id_report_id_fkey"
      columns: ["organisation_id","report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"baseline_wave_id": string,"cohort_id": string | null,"comparison_wave_id": string,"created_at": string,"created_by": string,"family_id": string,"flagged_at": string | null,"id": string,"instrument_version_id": string | null,"language": Database["public"]['Enums']["language_code"],"limitations": string | null,"needs_review": boolean,"next_steps": string | null,"organisation_id": string,"period_from": string | null,"period_to": string | null,"programme_id": string,"resolution_note": string | null,"resolved_at": string | null,"resolved_by": string | null,"returned_note": string | null,"review_reason": string | null,"revoke_reason": string | null,"revoked_at": string | null,"revoked_by": string | null,"status": Database["public"]['Enums']["report_status"],"submitted_at": string | null,"submitted_by": string | null,"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"baseline_wave_id": string,"cohort_id"?: string | null,"comparison_wave_id": string,"created_at"?: string,"created_by"?: string,"family_id"?: string,"flagged_at"?: string | null,"id"?: string,"instrument_version_id"?: string | null,"language"?: Database["public"]['Enums']["language_code"],"limitations"?: string | null,"needs_review"?: boolean,"next_steps"?: string | null,"organisation_id": string,"period_from"?: string | null,"period_to"?: string | null,"programme_id": string,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"returned_note"?: string | null,"review_reason"?: string | null,"revoke_reason"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"baseline_wave_id"?: string,"cohort_id"?: string | null,"comparison_wave_id"?: string,"created_at"?: string,"created_by"?: string,"family_id"?: string,"flagged_at"?: string | null,"id"?: string,"instrument_version_id"?: string | null,"language"?: Database["public"]['Enums']["language_code"],"limitations"?: string | null,"needs_review"?: boolean,"next_steps"?: string | null,"organisation_id"?: string,"period_from"?: string | null,"period_to"?: string | null,"programme_id"?: string,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"returned_note"?: string | null,"review_reason"?: string | null,"revoke_reason"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "reports_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "reports_organisation_id_instrument_version_id_fkey"
      columns: ["organisation_id","instrument_version_id"]
isOneToOne: false
      referencedRelation: "instrument_versions"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "reports_organisation_id_programme_id_baseline_wave_id_fkey"
      columns: ["organisation_id","programme_id","baseline_wave_id"]
isOneToOne: false
      referencedRelation: "programme_waves"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "reports_organisation_id_programme_id_cohort_id_fkey"
      columns: ["organisation_id","programme_id","cohort_id"]
isOneToOne: false
      referencedRelation: "cohorts"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "reports_organisation_id_programme_id_comparison_wave_id_fkey"
      columns: ["organisation_id","programme_id","comparison_wave_id"]
isOneToOne: false
      referencedRelation: "programme_waves"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "reports_organisation_id_programme_id_fkey"
      columns: ["organisation_id","programme_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "reports_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "reports_revoked_by_fkey"
      columns: ["revoked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "reports_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"retention_holds": {
                  Row: {
                    "decided_at": string,"decided_by": string,"keep_until": string,"organisation_id": string,"participant_id": string,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "decided_at"?: string,"decided_by": string,"keep_until": string,"organisation_id": string,"participant_id": string,"reason": string
                  }
                  Update: {
                    "decided_at"?: string,"decided_by"?: string,"keep_until"?: string,"organisation_id"?: string,"participant_id"?: string,"reason"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "retention_holds_organisation_id_decided_by_fkey"
      columns: ["organisation_id","decided_by"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["organisation_id","user_id"]
    },{
      foreignKeyName: "retention_holds_organisation_id_participant_id_fkey"
      columns: ["organisation_id","participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"sessions": {
                  Row: {
                    "cohort_id": string,"created_at": string,"created_by": string,"ends_at": string | null,"facilitator_id": string | null,"facilitator_name": string | null,"format": Database["public"]['Enums']["session_format"],"id": string,"kind": Database["public"]['Enums']["session_kind"],"mode": Database["public"]['Enums']["delivery_mode"],"objectives": string | null,"online_link": string | null,"organisation_id": string,"programme_id": string,"report_submitted_at": string | null,"report_submitted_by": string | null,"session_date": string,"shared_summary": string | null,"starts_at": string | null,"status": Database["public"]['Enums']["session_status"],"title": string,"updated_at": string,"venue": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cohort_id": string,"created_at"?: string,"created_by"?: string,"ends_at"?: string | null,"facilitator_id"?: string | null,"facilitator_name"?: string | null,"format"?: Database["public"]['Enums']["session_format"],"id"?: string,"kind": Database["public"]['Enums']["session_kind"],"mode"?: Database["public"]['Enums']["delivery_mode"],"objectives"?: string | null,"online_link"?: string | null,"organisation_id": string,"programme_id": string,"report_submitted_at"?: string | null,"report_submitted_by"?: string | null,"session_date": string,"shared_summary"?: string | null,"starts_at"?: string | null,"status"?: Database["public"]['Enums']["session_status"],"title": string,"updated_at"?: string,"venue"?: string | null
                  }
                  Update: {
                    "cohort_id"?: string,"created_at"?: string,"created_by"?: string,"ends_at"?: string | null,"facilitator_id"?: string | null,"facilitator_name"?: string | null,"format"?: Database["public"]['Enums']["session_format"],"id"?: string,"kind"?: Database["public"]['Enums']["session_kind"],"mode"?: Database["public"]['Enums']["delivery_mode"],"objectives"?: string | null,"online_link"?: string | null,"organisation_id"?: string,"programme_id"?: string,"report_submitted_at"?: string | null,"report_submitted_by"?: string | null,"session_date"?: string,"shared_summary"?: string | null,"starts_at"?: string | null,"status"?: Database["public"]['Enums']["session_status"],"title"?: string,"updated_at"?: string,"venue"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sessions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "sessions_organisation_id_facilitator_id_fkey"
      columns: ["organisation_id","facilitator_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["organisation_id","user_id"]
    },{
      foreignKeyName: "sessions_organisation_id_programme_id_cohort_id_fkey"
      columns: ["organisation_id","programme_id","cohort_id"]
isOneToOne: false
      referencedRelation: "cohorts"
      referencedColumns: ["organisation_id","programme_id","id"]
    },{
      foreignKeyName: "sessions_report_submitted_by_fkey"
      columns: ["report_submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                }
          }
          Views: {
            "current_consents": {
                  Row: {
                    "created_at": string,"method": string,"notice_id": string,"organisation_id": string,"participant_id": string,"purpose": Database["public"]['Enums']["consent_purpose"],"recorded_by": string,"recorded_on": string,"status": Database["public"]['Enums']["consent_status"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "consent_records_organisation_id_participant_id_fkey"
      columns: ["organisation_id","participant_id"]
isOneToOne: false
      referencedRelation: "participants"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "consent_records_organisation_id_purpose_notice_id_fkey"
      columns: ["organisation_id","purpose","notice_id"]
isOneToOne: false
      referencedRelation: "consent_notices"
      referencedColumns: ["organisation_id","purpose","id"]
    },{
      foreignKeyName: "consent_records_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_full_name": string,"p_language": Database["public"]['Enums']["language_code"],"p_token_hash": string,"p_user": string }; Returns: string
                           },
"anonymise_participant":
{ Args: { "p_participant": string,"p_reason": string }; Returns: undefined
                           },
"approve_report":
{ Args: { "p_actor": string,"p_content": Json,"p_content_hash": string,"p_external": Json,"p_filters": Json,"p_formula_version": string,"p_members": Json,"p_report": string }; Returns: undefined
                           },
"archive_organisation":
{ Args: { "p_archived": boolean,"p_org": string }; Returns: undefined
                           },
"claim_password_link":
{ Args: { "p_token_hash": string }; Returns: string
                           },
"commit_import":
{ Args: { "p_batch": string }; Returns: Json
                           },
"create_follow_up":
{ Args: { "p_action": string,"p_assigned_to"?: string,"p_challenge": string,"p_due_on": string,"p_enrolment": string,"p_responsible"?: Database["public"]['Enums']["responsible_party"],"p_session"?: string }; Returns: string
                           },
"create_indicator":
{ Args: { "p_code": string,"p_label_en": string,"p_label_ms": string,"p_max"?: number,"p_min"?: number,"p_needs_month"?: boolean,"p_options"?: Json,"p_org": string,"p_type": Database["public"]['Enums']["indicator_type"],"p_unit": string }; Returns: string
                           },
"create_instrument":
{ Args: { "p_code": string,"p_name_en": string,"p_name_ms": string,"p_org": string }; Returns: string
                           },
"create_invitation":
{ Args: { "p_email": string,"p_org": string,"p_role": Database["public"]['Enums']["member_role"],"p_token_hash": string }; Returns: string
                           },
"create_organisation":
{ Args: { "p_code_prefix"?: string,"p_language"?: Database["public"]['Enums']["language_code"],"p_name": string,"p_slug": string,"p_synthetic"?: boolean }; Returns: string
                           },
"create_session":
{ Args: { "p_cohort": string,"p_ends_at"?: string,"p_enrolments"?: (string)[],"p_facilitator"?: string,"p_facilitator_name"?: string,"p_format"?: Database["public"]['Enums']["session_format"],"p_kind": Database["public"]['Enums']["session_kind"],"p_mode"?: Database["public"]['Enums']["delivery_mode"],"p_objectives"?: string,"p_online_link"?: string,"p_session_date": string,"p_starts_at"?: string,"p_title": string,"p_venue"?: string }; Returns: string
                           },
"decide_import_row":
{ Args: { "p_decision": string,"p_row": string }; Returns: undefined
                           },
"discard_import":
{ Args: { "p_batch": string }; Returns: undefined
                           },
"end_retention_hold":
{ Args: { "p_participant": string }; Returns: undefined
                           },
"enrol_participant":
{ Args: { "p_age_band"?: string,"p_business_sector"?: string,"p_business_stage"?: string,"p_cohort": string,"p_consent_date"?: string,"p_consent_method"?: string,"p_consents"?: Json,"p_district"?: string,"p_enrolled_on"?: string,"p_full_name"?: string,"p_participant"?: string,"p_phone"?: string,"p_preferred_language"?: Database["public"]['Enums']["language_code"],"p_registration_ref"?: string }; Returns: {
              "enrolment_id": string,"participant_id": string
            }[]
                           },
"find_participant_matches":
{ Args: { "p_full_name": string,"p_org": string,"p_phone"?: string,"p_registration_ref"?: string }; Returns: {
              "code": string,"district": string,"full_name": string,"match_kind": string,"participant_id": string
            }[]
                           },
"forget_attempts":
{ Args: { "p_key_hash": string,"p_kind": string }; Returns: undefined
                           },
"import_answers":
{ Args: { "p_check"?: string,"p_file_hash": string,"p_file_name": string,"p_programme": string,"p_reason"?: string,"p_rows": Json,"p_version"?: string,"p_wave": string }; Returns: Json
                           },
"import_matches":
{ Args: { "p_batch": string }; Returns: {
              "code": string,"district": string,"full_name": string,"is_enrolled": boolean,"participant_id": string,"row_id": string
            }[]
                           },
"last_backup":
{ Args: Record<PropertyKey, never>; Returns: {
              "is_encrypted": boolean,"made_at": string
            }[]
                           },
"log_export":
{ Args: { "p_enrolments": (string)[],"p_file_hash": string,"p_filters": Json,"p_formula_version": string,"p_language": Database["public"]['Enums']["language_code"],"p_layout": string,"p_programme": string,"p_purpose": Database["public"]['Enums']["export_purpose"],"p_row_count": number }; Returns: string
                           },
"log_new_password":
{ Args: { "p_by_person": boolean,"p_user": string }; Returns: undefined
                           },
"log_reading":
{ Args: { "p_participant": string }; Returns: undefined
                           },
"mark_attendance":
{ Args: { "p_marks": Json,"p_reason"?: string,"p_session": string }; Returns: Json
                           },
"member_two_step":
{ Args: { "p_org": string }; Returns: {
              "is_on": boolean,"user_id": string
            }[]
                           },
"my_sign_in":
{ Args: Record<PropertyKey, never>; Returns: {
              "has_device": boolean,"platform_must": boolean,"platform_waiting": boolean,"step_done": boolean,"waiting": Json
            }[]
                           },
"new_instrument_version":
{ Args: { "p_instrument": string }; Returns: string
                           },
"new_report_version":
{ Args: { "p_report": string }; Returns: string
                           },
"password_link_is_open":
{ Args: { "p_token_hash": string }; Returns: boolean
                           },
"publish_consent_notice":
{ Args: { "p_body_en": string,"p_body_ms": string,"p_org": string,"p_purpose": Database["public"]['Enums']["consent_purpose"] }; Returns: string
                           },
"publish_instrument_version":
{ Args: { "p_version": string }; Returns: undefined
                           },
"reassign_follow_up":
{ Args: { "p_assigned_to": string,"p_follow_up": string }; Returns: undefined
                           },
"record_consent":
{ Args: { "p_method"?: string,"p_note"?: string,"p_participant": string,"p_purpose": Database["public"]['Enums']["consent_purpose"],"p_recorded_on": string,"p_status": Database["public"]['Enums']["consent_status"] }; Returns: undefined
                           },
"resolve_export_review":
{ Args: { "p_export": string,"p_note": string }; Returns: undefined
                           },
"resolve_report_review":
{ Args: { "p_note": string,"p_report": string }; Returns: undefined
                           },
"retention_calendar":
{ Args: { "p_org": string }; Returns: {
              "month": string,"people": number
            }[]
                           },
"retention_due":
{ Args: { "p_org": string }; Returns: {
              "code": string,"last_ended_on": string,"participant_id": string,"review_on": string
            }[]
                           },
"retire_instrument_version":
{ Args: { "p_retired": boolean,"p_version": string }; Returns: undefined
                           },
"return_report":
{ Args: { "p_note": string,"p_report": string }; Returns: undefined
                           },
"revoke_invitation":
{ Args: { "p_invitation": string }; Returns: undefined
                           },
"revoke_report":
{ Args: { "p_reason": string,"p_report": string }; Returns: undefined
                           },
"save_assessment":
{ Args: { "p_assessed_on": string,"p_enrolment": string,"p_finalise"?: boolean,"p_items"?: Json,"p_reason"?: string,"p_score"?: number,"p_state"?: Database["public"]['Enums']["value_state"],"p_version": string,"p_wave": string }; Returns: string
                           },
"save_coaching_summary":
{ Args: { "p_session": string,"p_submit"?: boolean,"p_summary": string }; Returns: undefined
                           },
"save_instrument_version":
{ Args: { "p_direction": Database["public"]['Enums']["score_direction"],"p_items"?: Json,"p_score_max": number,"p_score_min": number,"p_scoring": Database["public"]['Enums']["scoring_method"],"p_unit_en": string,"p_unit_ms": string,"p_version": string }; Returns: undefined
                           },
"save_outcomes":
{ Args: { "p_enrolment": string,"p_reason"?: string,"p_values": Json,"p_wave": string }; Returns: number
                           },
"set_enrolment_status":
{ Args: { "p_enrolment": string,"p_on"?: string,"p_reason"?: string,"p_status": Database["public"]['Enums']["enrolment_status"] }; Returns: undefined
                           },
"set_member":
{ Args: { "p_org": string,"p_role": Database["public"]['Enums']["member_role"],"p_status": Database["public"]['Enums']["member_status"],"p_user": string }; Returns: undefined
                           },
"set_platform_two_step":
{ Args: { "p_must": boolean }; Returns: undefined
                           },
"set_retention_hold":
{ Args: { "p_participant": string,"p_reason": string,"p_until": string }; Returns: undefined
                           },
"settle_attempt":
{ Args: { "p_attempt": number,"p_right": boolean }; Returns: undefined
                           },
"settle_password_link":
{ Args: { "p_done": boolean,"p_token_hash": string }; Returns: undefined
                           },
"share_report":
{ Args: { "p_report": string,"p_viewer": string }; Returns: undefined
                           },
"stage_import":
{ Args: { "p_cohort": string,"p_file_hash": string,"p_file_name": string,"p_mapping": Json,"p_rows": Json }; Returns: string
                           },
"start_attempt":
{ Args: { "p_key_hash": string,"p_kind": string }; Returns: {
              "attempt_id": number,"wait_seconds": number
            }[]
                           },
"start_password_link":
{ Args: { "p_email": string,"p_token_hash": string }; Returns: {
              "email": string,"language": Database["public"]['Enums']["language_code"]
            }[]
                           },
"stop_sharing":
{ Args: { "p_share": string }; Returns: undefined
                           },
"submit_report":
{ Args: { "p_report": string }; Returns: undefined
                           },
"transfer_enrolment":
{ Args: { "p_enrolment": string,"p_reason": string,"p_to_cohort": string }; Returns: undefined
                           },
"update_follow_up":
{ Args: { "p_due_on"?: string,"p_evidence_ref"?: string,"p_follow_up": string,"p_next_action"?: string,"p_next_challenge"?: string,"p_next_due_on"?: string,"p_next_responsible"?: Database["public"]['Enums']["responsible_party"],"p_progress"?: string,"p_result"?: string,"p_status": Database["public"]['Enums']["follow_up_status"] }; Returns: string
                           }
          }
          Enums: {
            "assessment_status": "draft"|"finalised"|"superseded","attendance_status": "present"|"absent"|"excused"|"unmarked","consent_purpose": "programme_monitoring"|"future_contact"|"research_use"|"identifiable_stories"|"photographs","consent_status": "granted"|"declined"|"withdrawn","delivery_mode": "in_person"|"online","enrolment_status": "active"|"completed"|"withdrawn"|"void","export_purpose": "monitoring"|"research","follow_up_status": "open"|"in_progress"|"completed"|"cancelled","indicator_type": "currency"|"count"|"scale"|"codes","language_code": "en"|"ms","member_role": "org_admin"|"programme_manager"|"coach"|"viewer","member_status": "active"|"suspended","report_status": "draft"|"in_review"|"approved"|"revoked","responsible_party": "participant"|"coach"|"organisation","score_direction": "higher_is_better"|"lower_is_better","scoring_method": "direct"|"sum_of_items","session_format": "group"|"individual","session_kind": "training"|"coaching","session_status": "scheduled"|"delivered"|"cancelled","target_measure": "relative_gain"|"score_gain","target_operator": "more_than"|"at_least","two_step_scope": "nobody"|"admins"|"managers"|"staff"|"everyone","value_source": "self_reported"|"documented","value_state": "recorded"|"missing"|"declined","version_status": "draft"|"published"|"retired","wave_kind": "baseline"|"post"|"follow_up"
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
  "public": {
          Enums: {
            "assessment_status": ["draft", "finalised", "superseded"],"attendance_status": ["present", "absent", "excused", "unmarked"],"consent_purpose": ["programme_monitoring", "future_contact", "research_use", "identifiable_stories", "photographs"],"consent_status": ["granted", "declined", "withdrawn"],"delivery_mode": ["in_person", "online"],"enrolment_status": ["active", "completed", "withdrawn", "void"],"export_purpose": ["monitoring", "research"],"follow_up_status": ["open", "in_progress", "completed", "cancelled"],"indicator_type": ["currency", "count", "scale", "codes"],"language_code": ["en", "ms"],"member_role": ["org_admin", "programme_manager", "coach", "viewer"],"member_status": ["active", "suspended"],"report_status": ["draft", "in_review", "approved", "revoked"],"responsible_party": ["participant", "coach", "organisation"],"score_direction": ["higher_is_better", "lower_is_better"],"scoring_method": ["direct", "sum_of_items"],"session_format": ["group", "individual"],"session_kind": ["training", "coaching"],"session_status": ["scheduled", "delivered", "cancelled"],"target_measure": ["relative_gain", "score_gain"],"target_operator": ["more_than", "at_least"],"two_step_scope": ["nobody", "admins", "managers", "staff", "everyone"],"value_source": ["self_reported", "documented"],"value_state": ["recorded", "missing", "declined"],"version_status": ["draft", "published", "retired"],"wave_kind": ["baseline", "post", "follow_up"]
          }
        }
} as const
