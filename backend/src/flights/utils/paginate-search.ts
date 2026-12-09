import {
  PAGE_SIZE,
  paginate,
  skipFor,
} from '../../common/pagination/pagination';

// GEN-05: one page of 10 of each sorted search list (outbound, and return on a
// round trip). A page past the end is empty, like the other paginated lists.
export function paginateFlightSearch<T>(
  result: { outbound: T[]; return?: T[] },
  page = 1,
  returnPage = 1,
) {
  const pageOf = (items: T[], n: number) =>
    paginate(items.slice(skipFor(n), skipFor(n) + PAGE_SIZE), items.length, n);
  return {
    outbound: pageOf(result.outbound, page),
    ...(result.return === undefined
      ? {}
      : { return: pageOf(result.return, returnPage) }),
  };
}
