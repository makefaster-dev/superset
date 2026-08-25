/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * Pre-compress built static assets with Brotli (quality 11) and gzip (level 9)
 * so the web server can serve maximum-compression `.br`/`.gz` siblings instead
 * of compressing on the fly at a lower quality per request.
 *
 * Runs automatically after `npm run build` (see the `postbuild` script).
 * Only text assets above a minimum size are compressed, and siblings are
 * skipped when they are already newer than their source.
 */

/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const os = require('os');
const {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} = require('worker_threads');

const ASSETS_DIR = path.resolve(__dirname, '../../superset/static/assets');
const EXTENSIONS = new Set([
  '.js',
  '.css',
  '.svg',
  '.json',
  '.geojson',
  '.html',
  '.map',
]);
const MIN_SIZE = 4096; // compressing tiny files is not worth a request's time

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

function compressFile(file) {
  const source = fs.readFileSync(file);
  const brPath = `${file}.br`;
  const gzPath = `${file}.gz`;
  const srcMtime = fs.statSync(file).mtimeMs;

  const fresh = p => {
    try {
      return fs.statSync(p).mtimeMs >= srcMtime;
    } catch {
      return false;
    }
  };

  if (!fresh(brPath)) {
    const br = zlib.brotliCompressSync(source, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: source.length,
      },
    });
    if (br.length < source.length) fs.writeFileSync(brPath, br);
  }
  if (!fresh(gzPath)) {
    const gz = zlib.gzipSync(source, { level: 9 });
    if (gz.length < source.length) fs.writeFileSync(gzPath, gz);
  }
}

if (!isMainThread) {
  for (const file of workerData.files) compressFile(file);
  parentPort.postMessage('done');
} else {
  const started = Date.now();
  if (!fs.existsSync(ASSETS_DIR)) {
    console.log(`precompress-assets: ${ASSETS_DIR} does not exist, skipping`);
    process.exit(0);
  }
  const files = listFiles(ASSETS_DIR).filter(
    f => EXTENSIONS.has(path.extname(f)) && fs.statSync(f).size >= MIN_SIZE,
  );
  const workers = Math.max(1, Math.min(os.cpus().length, 8));
  const buckets = Array.from({ length: workers }, () => []);
  files.forEach((f, i) => buckets[i % workers].push(f));
  let finished = 0;
  buckets
    .filter(b => b.length > 0)
    .forEach(bucket => {
      const worker = new Worker(__filename, { workerData: { files: bucket } });
      worker.on('message', () => {
        finished += 1;
      });
      worker.on('exit', () => {
        if (finished >= buckets.filter(b => b.length > 0).length) {
          console.log(
            `precompress-assets: compressed ${files.length} assets in ${
              Math.round((Date.now() - started) / 100) / 10
            }s`,
          );
        }
      });
    });
}
