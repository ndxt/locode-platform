import { describe, expect, it } from 'vitest';
import {
  avatarContract,
  buttonContract,
  cardContract,
  checkboxContract,
  checkableTagContract,
  containerContract,
  dividerContract,
  formItemContract,
  modalContract,
  radioContract,
  tagContract,
  typographyParagraphContract,
  typographyTextContract,
  typographyTitleContract,
} from '../contracts';
import { createSchemaNodeFromContract } from './create-schema-node';
import { defineContractProps, type ComponentContract } from './contract';

describe('createSchemaNodeFromContract', () => {
  it('creates a schema node with generated id and default props', () => {
    const contract: ComponentContract = {
      componentType: 'Button',
      version: '1.0.0',
      props: defineContractProps({
        type: {
          type: 'string',
          default: 'primary',
        },
        danger: {
          type: 'boolean',
          default: false,
        },
      }),
      children: {
        type: 'none',
      },
    };

    const node = createSchemaNodeFromContract(contract);

    expect(node.component).toBe('Button');
    expect(node.id).toMatch(/^button-/);
    expect(node.props).toEqual({
      type: 'primary',
      danger: false,
    });
    expect(node.children).toBeUndefined();
  });

  it('initializes empty children for container-like components', () => {
    const contract: ComponentContract = {
      componentType: 'Container',
      version: '1.0.0',
      children: {
        type: 'nodes',
      },
    };

    const node = createSchemaNodeFromContract(contract, { id: 'container-custom' });

    expect(node).toEqual({
      id: 'container-custom',
      component: 'Container',
      children: [],
    });
  });

  it('initializes default text children from built-in contracts', () => {
    expect(createSchemaNodeFromContract(buttonContract, { id: 'button-1' }).children).toBe('按钮');
    expect(createSchemaNodeFromContract(tagContract, { id: 'tag-1' }).children).toBe('标签');
    expect(createSchemaNodeFromContract(checkableTagContract, { id: 'tag-2' }).children).toBe('标签');
    expect(createSchemaNodeFromContract(typographyTextContract, { id: 'text-1' }).children).toBe('文本');
    expect(createSchemaNodeFromContract(typographyTitleContract, { id: 'title-1' }).children).toBe('标题');
    expect(createSchemaNodeFromContract(typographyParagraphContract, { id: 'paragraph-1' }).children).toBe('段落文本');
    expect(createSchemaNodeFromContract(checkboxContract, { id: 'checkbox-1' }).children).toBe('复选框');
    expect(createSchemaNodeFromContract(radioContract, { id: 'radio-1' }).children).toBe('单选框');
    expect(createSchemaNodeFromContract(dividerContract, { id: 'divider-1' }).children).toBe('分割线');
    expect(createSchemaNodeFromContract(avatarContract, { id: 'avatar-1' }).children).toBe('头像');
  });

  it('keeps container mixed children as empty arrays when no text default exists', () => {
    expect(createSchemaNodeFromContract(containerContract, { id: 'container-1' }).children).toEqual([]);
    expect(createSchemaNodeFromContract(cardContract, { id: 'card-1' }).children).toEqual([]);
    expect(createSchemaNodeFromContract(modalContract, { id: 'modal-1' }).children).toEqual([]);
    expect(createSchemaNodeFromContract(formItemContract, { id: 'form-item-1' }).children).toEqual([]);
  });

  it('deep clones object defaults so later mutations do not leak', () => {
    const contract: ComponentContract = {
      componentType: 'Table',
      version: '1.0.0',
      props: defineContractProps({
        pagination: {
          type: 'object',
          default: {
            pageSize: 10,
          },
        },
      }),
      children: {
        type: 'none',
      },
    };

    const first = createSchemaNodeFromContract(contract);
    const second = createSchemaNodeFromContract(contract);

    (first.props?.pagination as { pageSize: number }).pageSize = 20;

    expect(second.props).toEqual({
      pagination: {
        pageSize: 10,
      },
    });
  });
});
