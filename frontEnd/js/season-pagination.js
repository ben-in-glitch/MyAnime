// The first page has already confirmed that page 2 exists.
export async function findLastPage(fetchPage) {
  let low = 2;
  let high;
  for (let page = 2; page <= 1024;) {
    const { media, hasNextPage } = await fetchPage(page);
    if (!Array.isArray(media) || typeof hasNextPage !== "boolean") {
      throw new Error("Invalid page information");
    }
    if (!media.length) high = page - 1;
    else if (!hasNextPage) return page;
    else low = page + 1;

    if (low === high) return low;
    if (high < low) break;
    page = high === undefined ? page * 2 : Math.floor((low + high) / 2);
  }
  throw new Error("Cannot determine last page");
}

export function pageNumbers(current, total) {
  const start = Math.max(1, Math.min(current - 2, total - 4));
  const end = Math.min(total, start + 4);
  const pages = [];
  if (start > 1) pages.push(1);
  if (start > 2) pages.push(null);
  for (let page = start; page <= end; page++) pages.push(page);
  if (end < total - 1) pages.push(null);
  if (end < total) pages.push(total);
  return pages;
}
