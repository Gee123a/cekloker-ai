-- Skip placeholder '-' dan naikkan status 'Unverified Scan' saat laporan terverifikasi masuk.
CREATE OR REPLACE FUNCTION public.sync_verified_report_to_blacklist()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.is_email_verified = true AND (TG_OP = 'INSERT' OR OLD.is_email_verified = false) THEN
        -- 1. Upsert Phone Entity
        IF NEW.suspect_contact NOT IN ('', '-') THEN
        INSERT INTO public.blacklist_entities (entity_type, normalized_value, display_label, report_count, total_loss_idr, highest_risk_status, last_reported_at)
        VALUES ('phone', regexp_replace(NEW.suspect_contact, '[^0-9+]', '', 'g'), NEW.suspect_contact, 1, NEW.financial_loss_idr, NEW.risk_status, NEW.reported_at)
        ON CONFLICT (normalized_value) DO UPDATE SET
            report_count = public.blacklist_entities.report_count + 1,
            total_loss_idr = public.blacklist_entities.total_loss_idr + EXCLUDED.total_loss_idr,
            highest_risk_status = CASE WHEN public.blacklist_entities.highest_risk_status = 'Unverified Scan'
                THEN EXCLUDED.highest_risk_status ELSE public.blacklist_entities.highest_risk_status END,
            last_reported_at = GREATEST(public.blacklist_entities.last_reported_at, EXCLUDED.last_reported_at);
        END IF;

        -- 2. Upsert Bank/E-Wallet Entity
        IF NEW.suspect_payment_account NOT IN ('', '-') THEN
        INSERT INTO public.blacklist_entities (entity_type, normalized_value, display_label, report_count, total_loss_idr, highest_risk_status, last_reported_at)
        VALUES ('bank_account', upper(regexp_replace(NEW.suspect_payment_account, '\s+', '', 'g')), NEW.suspect_payment_account, 1, NEW.financial_loss_idr, NEW.risk_status, NEW.reported_at)
        ON CONFLICT (normalized_value) DO UPDATE SET
            report_count = public.blacklist_entities.report_count + 1,
            total_loss_idr = public.blacklist_entities.total_loss_idr + EXCLUDED.total_loss_idr,
            highest_risk_status = CASE WHEN public.blacklist_entities.highest_risk_status = 'Unverified Scan'
                THEN EXCLUDED.highest_risk_status ELSE public.blacklist_entities.highest_risk_status END,
            last_reported_at = GREATEST(public.blacklist_entities.last_reported_at, EXCLUDED.last_reported_at);
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
