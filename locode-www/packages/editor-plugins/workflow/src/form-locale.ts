import { useEffect, useRef } from 'react';
import type { FormInstance } from 'antd';
import { useCurrentLocale } from '@shenbi/i18n';

/** Refresh only existing local errors; do not submit or change field values. */
export function useRefreshWorkflowFormErrors<Values>(form: FormInstance<Values>) {
  const locale = useCurrentLocale();
  const previousLocale = useRef(locale);
  useEffect(() => {
    if (previousLocale.current === locale) return;
    previousLocale.current = locale;
    const invalidNames = form
      .getFieldsError()
      .filter((field) => field.errors.length > 0)
      .map((field) => field.name);
    if (invalidNames.length > 0) {
      void form.validateFields(invalidNames).catch(() => undefined);
    }
  }, [form, locale]);
}
