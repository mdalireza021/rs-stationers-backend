import { csvList, type CsvColumn } from '../../common/csv/csv.js';
import type { CustomerExportRow } from './customer.repository.js';

/** The columns of the admin customer export: one line per customer. */
export const CUSTOMER_EXPORT_COLUMNS: readonly CsvColumn<CustomerExportRow>[] =
  [
    { header: 'customerId', value: (customer) => customer.customerId },
    { header: 'email', value: (customer) => customer.email },
    { header: 'firstName', value: (customer) => customer.firstName },
    { header: 'lastName', value: (customer) => customer.lastName },
    { header: 'phone', value: (customer) => customer.phone },
    { header: 'gender', value: (customer) => customer.gender },
    { header: 'dateOfBirth', value: (customer) => customer.dateOfBirth },
    { header: 'districtId', value: (customer) => customer.districtId },
    { header: 'cityId', value: (customer) => customer.cityId },
    { header: 'newsletter', value: (customer) => customer.newsletter },
    { header: 'roles', value: (customer) => csvList(customer.roles) },
    // Customers saved before `active` existed are active.
    { header: 'active', value: (customer) => customer.active !== false },
    { header: 'deleted', value: (customer) => customer.deleted === true },
    { header: 'deletedAt', value: (customer) => customer.deletedAt },
    { header: 'createdAt', value: (customer) => customer.createdAt },
  ];
