import { Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { AttributeRepository, type Executor } from './attribute.repository.js';
import { AttributeErrorCode, AttributeException } from './attributes.errors.js';
import { CategoryAttributeRepository } from './category-attribute.repository.js';
import type { SpecificationDto } from './dto/specification.dto.js';
import {
  validateSpecifications,
  type AllowedAttribute,
  type SpecificationInput,
} from './specification-validation.js';
import { SpecificationRepository } from './specification.repository.js';

/** The specifications of a product, checked against its categories. */
@Injectable()
export class SpecificationsService {
  constructor(
    private readonly specifications: SpecificationRepository,
    private readonly links: CategoryAttributeRepository,
    private readonly attributes: AttributeRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  async get(productCode: number): Promise<SpecificationDto[]> {
    return this.read(await this.requireProduct(productCode));
  }

  /** Replaces the whole list, or changes nothing and reports every problem. */
  async replace(
    productCode: number,
    inputs: SpecificationInput[],
  ): Promise<SpecificationDto[]> {
    const productId = await this.transactions.run(async (tx) => {
      const id = await this.requireProduct(productCode, tx, true);
      const { rows, errors } = validateSpecifications(
        inputs,
        await this.allowed(id, tx),
      );
      if (errors.length > 0) {
        throw new AttributeException(
          AttributeErrorCode.InvalidSpecifications,
          ...errors,
        );
      }
      await this.specifications.replace(id, rows, tx);
      return id;
    });
    return this.read(productId);
  }

  /** The attributes of all the product's categories; required in any counts. */
  private async allowed(
    productId: string,
    tx: Executor,
  ): Promise<AllowedAttribute[]> {
    const byId = new Map<string, AllowedAttribute>();
    for (const categoryId of await this.specifications.categoryIds(
      productId,
      tx,
    )) {
      for (const item of await this.links.effective(categoryId, tx)) {
        const { id, code, name, inputType, scope } = item.attribute;
        const required = item.isRequired || (byId.get(id)?.required ?? false);
        byId.set(id, {
          id,
          code,
          name,
          inputType,
          scope,
          required,
          options: new Map(),
        });
      }
    }
    const options = await this.attributes.optionsOf([...byId.keys()], tx);
    return [...byId.values()].map((attribute) => ({
      ...attribute,
      options: new Map(
        options
          .filter((option) => option.attributeId === attribute.id)
          .map((option) => [option.code, option.id]),
      ),
    }));
  }

  private async read(productId: string): Promise<SpecificationDto[]> {
    const byAttribute = new Map<number, SpecificationDto>();
    for (const row of await this.specifications.list(productId)) {
      const { attribute, value, option } = row;
      const item = byAttribute.get(attribute.code) ?? {
        attributeId: attribute.code,
        key: attribute.key,
        name: attribute.name,
        inputType: attribute.inputType,
        unit: attribute.unit,
        textValue: value.valueText,
        numberValue:
          value.valueNumber === null ? null : Number(value.valueNumber),
        booleanValue: value.valueBoolean,
        options: [],
      };
      if (option) {
        item.options.push({ optionId: option.code, value: option.value });
      }
      byAttribute.set(attribute.code, item);
    }
    return [...byAttribute.values()];
  }

  private async requireProduct(
    code: number,
    executor?: Executor,
    lock = false,
  ): Promise<string> {
    const id = await this.specifications.productId(code, executor, lock);
    if (!id) throw new AttributeException(AttributeErrorCode.ProductNotFound);
    return id;
  }
}
