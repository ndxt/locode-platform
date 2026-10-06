import { useEffect, useRef } from 'react';
import type { FormInstance } from 'antd';
import { useCurrentLocale } from './locale-hook';

/** Use only for forms whose validators are local; existing invalid fields are rechecked. */
export function useLocaleFormErrors(form: FormInstance): void {
  const locale = useCurrentLocale();
  const previousLocale = useRef(locale);
  useEffect(() => {
    if (previousLocale.current === locale) return;
    previousLocale.current = locale;
    const invalid = form.getFieldsError().filter((field) => field.errors.length > 0);
    if (invalid.length)
      void form.validateFields(invalid.map((field) => field.name)).catch(() => {});
  }, [form, locale]);
}
