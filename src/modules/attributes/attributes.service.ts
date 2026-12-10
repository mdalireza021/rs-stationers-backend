import { Injectable } from '@nestjs/common';
import type { Page } from '../../common/paging.js';
import { isDuplicateKeyOn, pgErrorCode } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import {
  AttributeRepository,
  type AttributeFilter,
  type AttributeRow,
  type OptionRow,
} from './attribute.repository.js';
import { AttributeErrorCode, AttributeException } from './attributes.errors.js';
import type {
  AttributeCreateDto,
  AttributeDto,
  AttributeOptionFormDto,
  AttributeUpdateDto,
} from './dto/attribute.dto.js';

/** foreign_key_violation; PostgreSQL 18 reports restrict_violation instead. */
const REFERENCE_VIOLATIONS = new Set(['23503', '23001']);
const isReferenced = (error: unknown): boolean =>
  REFERENCE_VIOLATIONS.has(pgErrorCode(error) ?? '');

const hasOptions = (inputType: string): boolean =>
  inputType === 'SELECT' || inputType === 'MULTI_SELECT';

export const toAttributeDto = (
  row: AttributeRow,
  options: readonly OptionRow[],
): AttributeDto => ({
  attributeId: row.code,
  key: row.key,
  name: row.name,
  inputType: row.inputType,
  scope: row.scope,
  unit: row.unit,
  options: options
    .filter((option) => option.attributeId === row.id)
    .map((option) => ({
      optionId: option.code,
      value: option.value,
      swatchHex: option.swatchHex,
      displayOrder: option.displayOrder,
    })),
});

/** Attribute definitions and their predefined options. */
@Injectable()
export class AttributesService {
  constructor(
    private readonly attributes: AttributeRepository,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(filter: AttributeFilter): Promise<Page<AttributeDto>> {
    const { items, totalCount } = await this.attributes.page(filter);
    const options = await this.attributes.optionsOf(items.map((a) => a.id));
    return {
      items: items.map((row) => toAttributeDto(row, options)),
      totalCount,
    };
  }

  async get(code: number): Promise<AttributeDto> {
    const row = await this.require(code);
    return toAttributeDto(row, await this.attributes.optionsOf([row.id]));
  }

  async create(form: AttributeCreateDto): Promise<AttributeDto> {
    const options = form.options ?? [];
    const problems: string[] = [];
    if (form.scope === 'VARIANT_OPTION' && form.inputType !== 'SELECT') {
      problems.push('A VARIANT_OPTION attribute must be of type SELECT');
    }
    if (options.length > 0 && !hasOptions(form.inputType)) {
      problems.push('Only SELECT and MULTI_SELECT attributes have options');
    }
    const values = options.map((option) => option.value.toLowerCase());
    if (new Set(values).size !== values.length) {
      problems.push('options must not repeat a value');
    }
    if (problems.length > 0) {
      throw new AttributeException(
        AttributeErrorCode.InvalidDefinition,
        ...problems,
      );
    }

    const code = await this.ids.next(ID_SEQUENCES.CATALOG_ATTRIBUTE);
    const optionCodes = await this.ids.reserve(
      ID_SEQUENCES.CATALOG_ATTRIBUTE_OPTION,
      options.length,
    );
    try {
      await this.transactions.run(async (tx) => {
        const row = await this.attributes.insert(
          {
            code,
            key: form.key,
            name: form.name,
            inputType: form.inputType,
            scope: form.scope,
            unit: form.unit || null,
          },
          tx,
        );
        await this.attributes.insertOptions(
          options.map((option, index) => ({
            code: optionCodes[index],
            attributeId: row.id,
            inputType: row.inputType,
            value: option.value,
            swatchHex: option.swatchHex ?? null,
            displayOrder: option.displayOrder ?? index,
          })),
          tx,
        );
      });
    } catch (error) {
      if (isDuplicateKeyOn(error, 'attribute_definitions_key_uq')) {
        throw new AttributeException(AttributeErrorCode.KeyInUse);
      }
      throw error;
    }
    return this.get(code);
  }

  /** Changes the name and unit; the key, type and scope are fixed. */
  async update(code: number, form: AttributeUpdateDto): Promise<AttributeDto> {
    const unit = form.unit || null;
    await this.transactions.run(async (tx) => {
      // The lock keeps a first value from arriving while the unit changes.
      const row = await this.attributes.findByCode(code, tx, true);
      if (!row) {
        throw new AttributeException(AttributeErrorCode.AttributeNotFound);
      }
      if (unit !== row.unit && (await this.attributes.hasValues(row.id, tx))) {
        throw new AttributeException(
          AttributeErrorCode.UnitLocked,
          'Products already have values of this attribute',
        );
      }
      await this.attributes.update(row.id, { name: form.name, unit }, tx);
    });
    return this.get(code);
  }

  async delete(code: number): Promise<void> {
    const row = await this.require(code);
    try {
      await this.transactions.run((tx) => this.attributes.delete(row.id, tx));
    } catch (error) {
      if (isReferenced(error)) {
        throw new AttributeException(
          AttributeErrorCode.AttributeInUse,
          'Remove it from categories and products first',
        );
      }
      throw error;
    }
  }

  async addOption(
    code: number,
    form: AttributeOptionFormDto,
  ): Promise<AttributeDto> {
    const row = await this.require(code);
    if (!hasOptions(row.inputType)) {
      throw new AttributeException(
        AttributeErrorCode.InvalidDefinition,
        'Only SELECT and MULTI_SELECT attributes have options',
      );
    }
    const optionCode = await this.ids.next(
      ID_SEQUENCES.CATALOG_ATTRIBUTE_OPTION,
    );
    // Without an order of its own, a new option goes last.
    const last = Math.max(
      -1,
      ...(await this.attributes.optionsOf([row.id])).map((o) => o.displayOrder),
    );
    await this.refusingDuplicateValue(() =>
      this.attributes.insertOptions([
        {
          code: optionCode,
          attributeId: row.id,
          inputType: row.inputType,
          value: form.value,
          swatchHex: form.swatchHex ?? null,
          displayOrder: form.displayOrder ?? last + 1,
        },
      ]),
    );
    return this.get(code);
  }

  async updateOption(
    code: number,
    optionCode: number,
    form: AttributeOptionFormDto,
  ): Promise<AttributeDto> {
    const row = await this.require(code);
    const found = await this.refusingDuplicateValue(() =>
      this.attributes.updateOption(row.id, optionCode, {
        value: form.value,
        swatchHex: form.swatchHex ?? null,
        displayOrder: form.displayOrder ?? 0,
      }),
    );
    if (!found) {
      throw new AttributeException(AttributeErrorCode.OptionNotFound);
    }
    return this.get(code);
  }

  async deleteOption(code: number, optionCode: number): Promise<AttributeDto> {
    const row = await this.require(code);
    let found: boolean;
    try {
      found = await this.attributes.deleteOption(row.id, optionCode);
    } catch (error) {
      if (isReferenced(error)) {
        throw new AttributeException(
          AttributeErrorCode.OptionInUse,
          'Products or variants use this option',
        );
      }
      throw error;
    }
    if (!found) {
      throw new AttributeException(AttributeErrorCode.OptionNotFound);
    }
    return this.get(code);
  }

  private async require(code: number): Promise<AttributeRow> {
    const row = await this.attributes.findByCode(code);
    if (!row) {
      throw new AttributeException(AttributeErrorCode.AttributeNotFound);
    }
    return row;
  }

  private async refusingDuplicateValue<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isDuplicateKeyOn(error, 'attribute_options_value_uq')) {
        throw new AttributeException(AttributeErrorCode.OptionValueInUse);
      }
      throw error;
    }
  }
}
