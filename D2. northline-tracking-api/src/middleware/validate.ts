import type { RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

type Part = 'params' | 'query' | 'body';
type Schemas = Partial<Record<Part, ZodType>>;

export function validate(schemas: Schemas): RequestHandler {
  return (req, res, next) => {
    const input: Partial<Record<Part, unknown>> = {};
    if (schemas.params) input.params = schemas.params.parse(req.params);
    if (schemas.query) input.query = schemas.query.parse(req.query);
    if (schemas.body) input.body = schemas.body.parse(req.body);
    res.locals.input = input;
    next();
  };
}

export function inputOf<T>(res: Response, part: Part): T {
  return (res.locals.input as Record<Part, unknown>)[part] as T;
}
