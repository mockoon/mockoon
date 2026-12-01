import { Request } from 'express';
import { get as objectGet } from 'object-path';
import { escapeRegExp } from './utils';

const isNum = (value: string) => !isNaN(parseFloat(value));

export const FILTERS = {
  eq: (data, query) =>
    String(data) === query ||
    (isNum(data) && isNum(query) && Number(data) === Number(query)),
  ne: (data, query) =>
    String(data) !== query &&
    (!isNum(data) || !isNum(query) || Number(data) !== Number(query)),
  gt: (data, query) => data > query,
  gte: (data, query) => data >= query,
  lt: (data, query) => data < query,
  lte: (data, query) => data <= query,
  like: (data, query) =>
    new RegExp(escapeRegExp(query), 'i').test(String(data)),
  start: (data, query) =>
    new RegExp(`^${escapeRegExp(query)}`, 'i').test(String(data)),
  end: (data, query) =>
    new RegExp(`${escapeRegExp(query)}$`, 'i').test(String(data))
} satisfies Record<string, (data: any, query: string) => boolean>;

const FILTERS_REGEX = `^(.*)_(${Object.keys(FILTERS).join('|')})$`;

export function parseFilters(queryParams: Request['query']): FilterData[] {
  const result: FilterData[] = [];

  for (const key in queryParams) {
    if (Object.prototype.hasOwnProperty.call(queryParams, key)) {
      const value = queryParams[key];
      const match = key.match(FILTERS_REGEX);

      if (!match) {
        continue;
      }

      const [, path, filter] = match as [string, string, Filter];

      if (typeof value === 'string') {
        result.push({ path, filter, value });
      } else if (Array.isArray(value)) {
        const values = value.filter(
          (item): item is string => typeof item === 'string'
        );

        if (values.length > 0) {
          result.push({
            path,
            filter,
            value: values.length === 1 ? values[0] : values
          });
        }
      }
    }
  }

  return result;
}

export function applyFilter(data: any, filterData: FilterData): boolean {
  const { filter, path, value } = filterData;
  const target = objectGet(data, path);

  if (Array.isArray(value)) {
    return filter === 'ne'
      ? value.every((val) => FILTERS[filter](target, val))
      : value.some((val) => FILTERS[filter](target, val));
  }

  return FILTERS[filter](target, value);
}

export type Filter = keyof typeof FILTERS;

export type FilterData = {
  path: string;
  filter: Filter;
  value: string | string[];
};
