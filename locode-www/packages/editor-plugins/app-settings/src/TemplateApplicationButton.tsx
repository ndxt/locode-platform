import React from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Descriptions,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Upload,
} from 'antd';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  APPLICATION_TEMPLATE_COMMANDS as COMMANDS,
  templateText as text,
  type ApplicationTemplateStatus,
} from './application-template';
import { TemplatePerson } from './TemplatePerson';

type Fields = {
  templateName: string;
  templateMemo?: string;
  templateTags?: string[];
  pictureFileId?: string;
  gitInfoBranch?: string;
  gitAccessToken?: string;
  anonymous?: boolean;
};

export function TemplateApplicationButton({
  invoke,
  disabled,
  currentUserCode,
}: {
  invoke: (id: string, payload?: unknown) => Promise<unknown>;
  disabled: boolean;
  currentUserCode?: string | undefined;
}) {
  useCurrentLocale();
  const [form] = Form.useForm<Fields>();
  const [status, setStatus] = React.useState<ApplicationTemplateStatus>();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const template = status?.template;
  const reviewerCode = template?.reviewer?.trim();
  const editable = !template || template.templateStatus === 'F';
  const canSubmit = editable && status?.eligible;
  const picture = Form.useWatch('pictureFileId', form);
  const anonymous = Form.useWatch('anonymous', form);

  React.useEffect(() => {
    let active = true;
    void invoke(COMMANDS.status).then(
      (value) => {
        if (active) setStatus(value as ApplicationTemplateStatus);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [invoke]);

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : text('failed'));
    } finally {
      setBusy(false);
    }
  };
  const show = () => {
    setOpen(true);
    void attempt(async () => {
      const next = (await invoke(COMMANDS.status)) as ApplicationTemplateStatus;
      setStatus(next);
      form.setFieldsValue({
        templateName: next.template?.templateName || next.applicationName || '',
        templateMemo: next.template?.templateMemo || '',
        templateTags: next.template?.templateTags ?? [],
        ...(next.template?.pictureFileId ? { pictureFileId: next.template.pictureFileId } : {}),
        gitInfoBranch: next.template?.gitInfoBranch || '',
      });
    });
  };
  const submit = ({ gitAccessToken, anonymous, ...fields }: Fields) => {
    if (!canSubmit || busy) return;
    void attempt(async () => {
      const token = anonymous ? '' : gitAccessToken?.trim();
      await invoke(COMMANDS.apply, {
        ...fields,
        templateTags: fields.templateTags ?? [],
        ...(token !== undefined && (token !== '' || anonymous) ? { gitAccessToken: token } : {}),
      });
      setStatus((await invoke(COMMANDS.status)) as ApplicationTemplateStatus);
      setOpen(false);
      form.resetFields();
    });
  };
  return (
    <>
      <Button disabled={disabled || busy} onClick={show}>
        {text(template ? 'viewApplication' : 'apply')}
      </Button>
      <Modal
        open={open}
        title={text(template ? 'viewApplication' : 'apply')}
        onCancel={() => {
          if (busy) return;
          setOpen(false);
          form.resetFields();
        }}
        destroyOnHidden
        footer={
          canSubmit ? (
            <Button type="primary" loading={busy} onClick={() => form.submit()}>
              {text('submitApplication')}
            </Button>
          ) : null
        }
      >
        <Space orientation="vertical" style={{ width: '100%' }}>
          {error && <Alert type="error" title={error} showIcon />}
          {!status?.eligible && editable && status && (
            <Alert
              type="warning"
              title={status.eligibilityMessage || text('applyRequirements')}
              showIcon
            />
          )}
          {editable && status?.eligible && status.latestVersionLabel && (
            <Alert
              type="info"
              showIcon
              title={text('applicantVersionHint', { version: status.latestVersionLabel })}
            />
          )}
          {template && (
            <>
              {template.templateStatus === 'T' &&
                template.hasNewVersion &&
                template.latestVersionLabel && (
                  <Alert
                    type="warning"
                    showIcon
                    title={text('applicantUpgradeNotice', {
                      latest: template.latestVersionLabel,
                      current: template.syncedVersionLabel || '-',
                    })}
                  />
                )}
              <Descriptions size="small" column={1}>
                <Descriptions.Item label={text('status')}>
                  <Tag>{text(`states.${template.templateStatus}`)}</Tag>
                </Descriptions.Item>
                <Descriptions.Item label={text('currentVersion')}>
                  {template.syncedVersionLabel ||
                    (template.lastUpdateTime ? '-' : text('notPulledYet'))}
                </Descriptions.Item>
                {(template.latestVersionLabel || status?.latestVersionLabel) && (
                  <Descriptions.Item label={text('latestVersion')}>
                    {template.latestVersionLabel || status?.latestVersionLabel}
                  </Descriptions.Item>
                )}
                {template.reviewComments && (
                  <Descriptions.Item label={text('reviewComments')}>
                    {template.reviewComments}
                  </Descriptions.Item>
                )}
                {reviewerCode && (
                  <Descriptions.Item label={text('reviewer')}>
                    <TemplatePerson
                      userCode={reviewerCode}
                      name={template.reviewerName}
                      contactLabel={
                        template.templateStatus === 'T' && template.hasNewVersion
                          ? text('contactToUpgrade')
                          : text('contactReviewer')
                      }
                      disabled={busy}
                      onContact={
                        currentUserCode && currentUserCode !== reviewerCode
                          ? () =>
                              void attempt(async () => {
                                await invoke(COMMANDS.contact, {
                                  userCode: reviewerCode,
                                  userName: template.reviewerName,
                                });
                              })
                          : undefined
                      }
                    />
                  </Descriptions.Item>
                )}
              </Descriptions>
            </>
          )}
          <Form form={form} layout="vertical" disabled={busy || !canSubmit} onFinish={submit}>
            <Form.Item label={text('gitUrl')}>
              <Input value={status?.gitUrl} readOnly />
            </Form.Item>
            <Form.Item
              name="templateName"
              label={text('name')}
              rules={[{ required: true, whitespace: true }]}
            >
              <Input maxLength={500} />
            </Form.Item>
            <Form.Item name="templateMemo" label={text('description')}>
              <Input.TextArea rows={3} maxLength={16000} />
            </Form.Item>
            <Form.Item name="templateTags" label={text('suggestedTags')}>
              <Select mode="tags" maxCount={30} placeholder={text('suggestedTagsPlaceholder')} />
            </Form.Item>
            <Form.Item name="gitInfoBranch" label={text('infoBranch')}>
              <Input placeholder={text('defaultBranch')} maxLength={255} />
            </Form.Item>
            {editable && (
              <Form.Item name="gitAccessToken" label={text('token')}>
                <Input.Password
                  disabled={Boolean(anonymous)}
                  autoComplete="new-password"
                  maxLength={4096}
                  placeholder={template?.hasCredential ? text('keepToken') : text('anonymousToken')}
                />
              </Form.Item>
            )}
            {editable && template?.hasCredential && (
              <Form.Item name="anonymous" valuePropName="checked">
                <Checkbox>{text('clearToken')}</Checkbox>
              </Form.Item>
            )}
            <Form.Item name="pictureFileId" hidden>
              <Input />
            </Form.Item>
            <Form.Item label={text('cover')}>
              <Space>
                <Upload
                  accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
                  showUploadList={false}
                  beforeUpload={(file) => {
                    void attempt(async () => {
                      const uploaded = (await invoke(COMMANDS.uploadCover, {
                        file,
                        folderPath: 'static/template-cover',
                      })) as { fileId?: string };
                      if (!uploaded.fileId) throw new Error(text('failed'));
                      form.setFieldValue('pictureFileId', uploaded.fileId);
                    });
                    return false;
                  }}
                >
                  <Button>{text('chooseCover')}</Button>
                </Upload>
                {picture && <span>{text('coverSelected')}</span>}
              </Space>
            </Form.Item>
          </Form>
        </Space>
      </Modal>
    </>
  );
}
