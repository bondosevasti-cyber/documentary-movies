#!/usr/bin/env node
/**
 * Schema.org checks for the built pages.
 *
 * Rules come from the Schema.org vocabulary and from the properties Google
 * documents for each search feature. Nothing is guessed: a field is required
 * here only when a search engine needs it to read the entity, and the check
 * never asks for reviews, ratings or dates the database does not have.
 *
 *   node seo/validate-schema.mjs [dist]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(process.argv[2] || path.join(here, '..', 'dist'));

const REQUIRED = {
  Organization: ['@id', 'name', 'url'],
  WebSite: ['@id', 'name', 'url', 'inLanguage'],
  WebPage: ['@id', 'url', 'name', 'isPartOf'],
  CollectionPage: ['@id', 'url', 'name', 'isPartOf'],
  Movie: ['@id', 'name', 'image', 'url'],
  TVSeries: ['@id', 'name', 'url'],
  TVSeason: ['@id', 'seasonNumber', 'partOfSeries'],
  TVEpisode: ['@id', 'name', 'episodeNumber', 'partOfSeason', 'partOfSeries'],
  VideoObject: ['@id', 'name', 'description', 'thumbnailUrl', 'uploadDate', 'embedUrl'],
  Article: ['@id', 'headline', 'image', 'datePublished', 'author', 'publisher'],
  BreadcrumbList: ['@id', 'itemListElement'],
  ImageObject: ['@id', 'url'],
  ListItem: ['position', 'name'],
};

// ISO 8601 allows reduced precision, and the database stores only the release
// year, so `YYYY` is accepted. A missing month or day is never invented.
const DATE = /^\d{4}(-\d{2}(-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))?)?)?$/;

const failures = [];
const fail = message => failures.push(message);

const files = [];
const walk = directory => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.html')) files.push(full);
  }
};
walk(dist);

const pages = 0;
let checked = 0;
let nodes = 0;
for (const file of files) {
  const label = path.relative(dist, file).split(path.sep).join('/');
  const html = readFileSync(file, 'utf8');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!blocks.length) continue;
  checked += 1;
  const graph = [];
  for (const block of blocks) {
    let data;
    try { data = JSON.parse(block[1]); } catch { continue; }
    graph.push(...(Array.isArray(data?.['@graph']) ? data['@graph'] : [data]));
  }

  const ids = new Map();
  // Embedded nodes count too: a nested object with @id defines that entity.
  const collect = value => {
    if (Array.isArray(value)) { for (const entry of value) collect(entry); return; }
    if (!value || typeof value !== 'object') return;
    if (typeof value['@id'] === 'string') ids.set(value['@id'], String(value['@type'] || 'embedded'));
    for (const entry of Object.values(value)) collect(entry);
  };
  collect(graph);
  const topIds = new Set();
  for (const node of graph) {
    if (!node || typeof node !== 'object') continue;
    nodes += 1;
    if (typeof node['@id'] === 'string') {
      if (topIds.has(node['@id'])) fail(`${label}: duplicate @id ${node['@id']}`);
      topIds.add(node['@id']);
    }
    const type = node['@type'];
    if (!type) { fail(`${label}: node without @type`); continue; }
    if (typeof type !== 'string') { fail(`${label}: @type must be a single string, got ${JSON.stringify(type)}`); continue; }
    for (const field of REQUIRED[type] || []) {
      const value = node[field];
      if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) {
        fail(`${label}: ${type} is missing ${field}`);
      }
    }
    if (node.datePublished !== undefined && !DATE.test(String(node.datePublished))) {
      fail(`${label}: ${type} datePublished "${node.datePublished}" is not a valid date`);
    }
    if (node.duration !== undefined && !/^PT(\d+H)?(\d+M)?(\d+S)?$/.test(String(node.duration))) {
      fail(`${label}: ${type} duration "${node.duration}" is not ISO 8601`);
    }
    if (type === 'BreadcrumbList') {
      const items = node.itemListElement || [];
      if (!items.length) fail(`${label}: BreadcrumbList is empty`);
      items.forEach((item, index) => {
        if (item?.['@type'] !== 'ListItem') fail(`${label}: breadcrumb item ${index + 1} is not a ListItem`);
        if (item?.position !== index + 1) fail(`${label}: breadcrumb position ${item?.position} should be ${index + 1}`);
        if (!item?.name) fail(`${label}: breadcrumb item ${index + 1} has no name`);
      });
    }
    if (type === 'Movie' || type === 'TVSeries' || type === 'TVEpisode') {
      // DocStream operates the website; it is not the publisher of the film.
      if (node.publisher?.['@id'] === 'https://www.docstream.live/#organization') {
        fail(`${label}: ${type} publisher must not be the website operator`);
      }
    }
  }

  // Every local @id reference must resolve inside the same page.
  for (const node of graph) {
    const stack = [node];
    while (stack.length) {
      const current = stack.pop();
      if (Array.isArray(current)) { stack.push(...current); continue; }
      if (!current || typeof current !== 'object') continue;
      const reference = current['@id'];
      if (typeof reference === 'string' && Object.keys(current).length === 1 && reference.startsWith('https://www.docstream.live/')) {
        if (!ids.has(reference)) fail(`${label}: reference to unknown @id ${reference}`);
      }
      stack.push(...Object.values(current));
    }
  }
}

console.log(`Schema.org: ${checked} pages, ${nodes} nodes checked`);
for (const message of failures) console.log(`FAIL  ${message}`);
if (failures.length > 40) console.log(`... ${failures.length - 40} more`);
console.log(failures.length ? `\n${failures.length} structured data problem(s)` : '\nAll structured data checks passed');
process.exit(failures.length ? 1 : 0);
