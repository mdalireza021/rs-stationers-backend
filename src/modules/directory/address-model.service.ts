import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import { Injectable } from '@nestjs/common';
import type { AddressSettings } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  type AddressModelValues,
  areaList,
  BLANK_ADDRESS,
  toAddressModel,
} from './address-model.js';
import { DirectoryService } from './directory.service.js';
import type {
  AddressFormResponseDto,
  AddressModelDto,
  AreaListResponseDto,
} from './dto/address-model.dto.js';

/** A saved address to build the model of. */
export interface SavedAddressValues {
  id: number;
  isDefault: boolean;
  values: AddressModelValues;
}

/** Builds address forms from the directory and the address settings. */
@Injectable()
export class AddressModelService {
  constructor(
    private readonly directory: DirectoryService,
    private readonly settings: SettingsService,
  ) {}

  /** The models of saved addresses, in the order given. */
  async models(
    addresses: readonly SavedAddressValues[],
    settings?: AddressSettings,
  ): Promise<AddressModelDto[]> {
    const districtIds = [
      ...new Set(addresses.map((address) => address.values.districtId)),
    ];
    const [inEffect, all, ...byDistrict] = await Promise.all([
      settings ?? this.settings.getAddressSettings(),
      this.directory.addressChoices(null),
      ...districtIds.map((id) => this.directory.addressChoices(id)),
    ]);
    const areas = new Map(
      districtIds.map((id, index) => [id, byDistrict[index].cities]),
    );
    return addresses.map(({ id, isDefault, values }) =>
      toAddressModel(
        id,
        isDefault,
        values,
        all.districts,
        areas.get(values.districtId) ?? [],
        inEffect,
      ),
    );
  }

  /** The form for a new address, in the mobile app's envelope. */
  async blankForm(): Promise<AddressFormResponseDto> {
    const [model] = await this.models([
      { id: 0, isDefault: false, values: BLANK_ADDRESS },
    ]);
    return { Data: model, Message: DEFAULT_SUCCESS_MESSAGE, ErrorList: [''] };
  }

  /**
   * The areas of a district, in the mobile app's envelope; only "Select Area"
   * for district 0, the "Select District" entry.
   * @throws NotFoundException when the district does not exist or is unpublished.
   */
  async areas(districtId: number): Promise<AreaListResponseDto> {
    const areas =
      districtId === 0
        ? []
        : (await this.directory.listCities(districtId)).Data.map((area) => ({
            id: area.Id,
            name: area.Name,
          }));
    return {
      Data: { AvailableAreas: areaList(areas, null) },
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }
}
