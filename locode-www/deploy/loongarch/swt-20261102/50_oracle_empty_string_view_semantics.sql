\set ON_ERROR_STOP on

-- Applied transactionally on 2026-11-02 to jsswtsp_oracle_mig/jsswtsp.
-- Replay only against the audited BEFORE definitions below. The MD5 guards
-- intentionally reject an already patched or independently edited view.

BEGIN;

SET ROLE jsswtsp_mig;

SET search_path TO jsswtsp,public;

DO $migration_guard$

BEGIN

  IF md5(pg_get_viewdef('jsswtsp.v_apply'::regclass,true)) <> '235f92cdee87a70e977812f4afe345d0' THEN RAISE EXCEPTION 'View v_apply changed since audit; merge the fix before applying'; END IF;

  IF md5(pg_get_viewdef('jsswtsp.v_user_task_list_all'::regclass,true)) <> 'ae9b89dd9ea889be8b74c906cc4c9b9b' THEN RAISE EXCEPTION 'View v_user_task_list_all changed since audit; merge the fix before applying'; END IF;

  IF md5(pg_get_viewdef('jsswtsp.v_user_transaffair'::regclass,true)) <> 'ce6eba1d6ffbef9beeebc6b8c27fce8d' THEN RAISE EXCEPTION 'View v_user_transaffair changed since audit; merge the fix before applying'; END IF;

END;

$migration_guard$;

CREATE OR REPLACE VIEW jsswtsp.v_apply AS
SELECT DISTINCT apply.no, apply.transact_affair_name, apply.chang_no, 
    apply.org_id, apply.internal_no, apply.item_id, apply.department, 
    apply.applicant_name, apply.istrack, apply.applicant_type, apply.apply_date, 
        CASE
            WHEN apply.isrisk = 1::numeric THEN 1
            WHEN apply.isrisk <> 1::numeric AND m_applyprocess.isrisk = 1::numeric THEN 2
            ELSE 0
        END AS isrisk, 
    substr(apply.item_id::text, (-7), 2) AS item_type, 
    v_hi_unitinfo.topunitcode, applyresult.finish_time, b_power.version, 
    NULL::text AS accept_no, NULL::text AS income_doc_no, 
    NULL::text AS dispatch_doc_no, outway.monitor_style, 
    maxprocess.status AS maxstatus, applyresult.status, applyresult.receivable, 
    applyresult.evaluation_type, applyresult.evaluation_lev, 
    applyresult.evaluation_date
   FROM m_apply AS apply
   LEFT JOIN m_applyprocess ON apply.internal_no::text = m_applyprocess.internal_no::text AND apply.item_id::text = m_applyprocess.item_id::text
   LEFT JOIN ( SELECT t.internal_no, t.item_id, t.no_ord, 
       max(t.status::text) AS status
      FROM m_applyprocess AS t
     WHERE ((t.internal_no, t.item_id, t.no_ord) IN ( SELECT p.internal_no, 
               p.item_id, max(p.no_ord) AS no_ord
              FROM m_applyprocess AS p
             GROUP BY p.internal_no, p.item_id))
     GROUP BY t.internal_no, t.item_id, t.no_ord) AS maxprocess ON apply.internal_no::text = maxprocess.internal_no::text AND apply.item_id::text = maxprocess.item_id::text
   LEFT JOIN m_applyresult AS applyresult ON apply.internal_no::text = applyresult.internal_no::text AND apply.item_id::text = applyresult.item_id::text
   LEFT JOIN b_power ON apply.item_id::text = b_power.item_id::text
   LEFT JOIN v_hi_unitinfo ON apply.org_id::text = v_hi_unitinfo.depno::text
   LEFT JOIN ( SELECT t.bj_type, t.bj_no, t.internal_no, t.item_id, 
    max(
        CASE
            WHEN t.monitor_style::text = '3'::text THEN '0'::character varying
            ELSE t.monitor_style
        END::text) AS monitor_style
   FROM m_outway AS t
  WHERE t.outtime IS NULL
  GROUP BY t.bj_type, t.bj_no, t.internal_no, t.item_id) AS outway ON outway.bj_no::text = apply.no::text AND outway.bj_type = '1'::bpchar
  WHERE b_power.version <> 0::numeric AND b_power.begin_time <= "sysdate"(0) AND (b_power.end_time IS NULL OR b_power.end_time > "sysdate"(0)) OR b_power.item_id IS NULL;

CREATE OR REPLACE VIEW jsswtsp.v_user_task_list_all AS
SELECT row_number() OVER () AS taskid, tk.wfinstid, tk.wfoptname, tk.wfopttag, 
    tk.nodeinstid, tk.unitcode, tk.usercode, tk.roletype, tk.rolecode, 
    tk.authdesc, tk.nodename, tk.nodetype, tk.nodeopttype, tk.optid, tk.optname, 
    tk.methodname, tk.opturl, tk.optmethod, tk.optparam, tk.optdesc, 
    tk.createtime, tk.promisetime, tk.timelimit, tk.expireoptsign, tk.optcode, 
    tk.expireopt, tk.flowphase, tk.nodecode, tk.grantor, tk.lastupdateuser, 
    tk.lastupdatetime, tk.inststate, tk.dj_id, tk.transaffairname, tk.bizstate, 
    tk.biztype, tk.orgcode, tk.orgname, tk.headunitcode, tk.headusercode, 
    tk.content, tk.powerid, tk.powername, tk.solvestatus, tk.solvetime, 
    tk.solvenote, tk.createuser, tk.createdate, tk.risktype, tk.riskdesc, 
    tk.riskresult, tk.transaffairno, tk.transaffairquerykey, tk.sendarchiveno, 
    tk.acceptarchiveno, wf.wfcode AS flowcode, tk.pfyj, tk.pfstyle, tk.flowtype, 
    tk.income_dept_name, tk.apply_user
   FROM ( SELECT t.wfinstid, t.wfoptname, t.wfopttag, t.nodeinstid, t.unitcode, 
            t.usercode, t.roletype, t.rolecode, t.authdesc, t.nodename, 
            t.nodetype, t.nodeopttype, t.optid, t.optname, t.methodname, 
            t.opturl, t.optmethod, t.optparam, t.optdesc, t.createtime, 
            t.promisetime, t.timelimit, t.expireoptsign, t.optcode, t.expireopt, 
            t.flowphase, t.nodecode, t.grantor, t.lastupdateuser, 
            t.lastupdatetime, t.inststate, e.dj_id, NULL::text AS transaffairname, 
            e.bizstate, e.biztype, e.headunitcode AS orgcode, e.orgname, 
            e.headunitcode, e.headusercode, e.content, e.powerid, e.powername, 
            e.solvestatus, e.solvetime, e.solvenote, e.createuser, e.createdate, 
            e.risktype, e.riskdesc, e.riskresult, NULL::text AS transaffairno, 
            e.transaffairquerykey, NULL::text AS sendarchiveno, 
            NULL::text AS acceptarchiveno, e.flowcode, NULL::text AS pfstyle, 
            NULL::text AS pfyj, 'gw'::text AS flowtype, 
            NULL::text AS income_dept_name, NULL::text AS apply_user
           FROM v_user_task_list AS t
      LEFT JOIN opt_base_info AS e ON t.wfinstid = e.flowinstid
   LEFT JOIN opt_apply_info AS j ON e.dj_id::text = j.dj_id::text
  WHERE (t.flowphase::text <> ALL (ARRAY['yh'::character varying, 'qf'::character varying, 'zwh'::character varying, 'gz'::character varying]::text[])) AND (e.biztype IS NULL OR e.biztype::text <> 'N'::text) AND j.dj_id IS NOT NULL) AS tk
   JOIN wf_flow_instance AS wf ON wf.wfinstid = tk.wfinstid
  ORDER BY COALESCE(tk.lastupdatetime, tk.createtime) DESC;

CREATE OR REPLACE VIEW jsswtsp.v_user_transaffair AS
SELECT row_number() OVER () AS transid, b.dj_id, b.optid, b.flowcode, 
    b.flowinstid, b.transaffairno, b.transaffairname, b.transaffairquerykey, 
    b.bizstate, b.biztype, b.orgcode, b.orgname, b.headunitcode, b.headusercode, 
    b.content, b.powerid, b.powername, b.solvestatus, b.solvetime, b.solvenote, 
    b.createuser, b.createdate, b.caseno, b.sendarchiveno, b.acceptarchiveno, 
    b.risktype, b.riskdesc, b.riskresult, b.isupload, a.usercode, 
    substr(b.powerid::text, 12, 2) AS subitemtype, NULL::text AS income_doc_no, 
    NULL::text AS income_dept_name, NULL::text AS income_dept_type, 
    zbunit.zbunitname, zbunit.zbunitshortname, hbunits.hbunitnames, 
    hbunits.hbunitshortnames, b.transaffairname AS doctitle, zwh.fwh, zwh.wjlx
   FROM opt_base_info AS b
   JOIN ( SELECT i.usercode, t.dj_id
           FROM opt_base_info AS t
      LEFT JOIN opt_idea_info AS i ON t.dj_id::text = i.dj_id::text
     GROUP BY i.usercode, t.dj_id) AS a ON a.dj_id::text = b.dj_id::text
   LEFT JOIN opt_zwh AS zwh ON b.dj_id::text = zwh.dj_id::text
   LEFT JOIN ( SELECT t.wfinstid, 
    string_agg(u.unitname::text, ','::text) AS zbunitname, 
    string_agg(u.unitshortname::text, ','::text) AS zbunitshortname
   FROM wf_organize AS t
   LEFT JOIN f_unitinfo AS u ON t.unitcode::text = u.unitcode::text
  WHERE t.rolecode::text = 'zbcsfb'::text
  GROUP BY t.wfinstid) AS zbunit ON b.flowinstid = zbunit.wfinstid
   LEFT JOIN ( SELECT t.wfinstid, 
    string_agg(u.unitname::text, ','::text) AS hbunitnames, 
    string_agg(u.unitshortname::text, ','::text) AS hbunitshortnames
   FROM wf_organize AS t
   LEFT JOIN f_unitinfo AS u ON t.unitcode::text = u.unitcode::text
  WHERE t.rolecode::text = 'hbcsfb'::text
  GROUP BY t.wfinstid) AS hbunits ON b.flowinstid = hbunits.wfinstid
  WHERE a.usercode IS NOT NULL
  ORDER BY b.createdate DESC, b.solvetime DESC;

COMMIT;
