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
 * Chart-plugin registration (and the ag-grid module setup that goes with it)
 * drags every chart plugin's control panel and its dependencies - grid,
 * editor, and charting libraries - into whatever bundle calls it. None of
 * that code is needed to paint the app shell or the home page, so it is
 * loaded through a dynamic import instead: the boot bundle stays small and
 * registration happens right after first paint.
 *
 * Any surface that needs the chart registries populated must await
 * `ensurePluginsLoaded()` before rendering; the route definitions gate their
 * lazy page chunks on it (see src/views/routes.tsx).
 */

let pluginsPromise: Promise<void> | undefined;

export function ensurePluginsLoaded(): Promise<void> {
  if (!pluginsPromise) {
    pluginsPromise = Promise.all([
      import(/* webpackChunkName: "pluginSetup" */ 'src/setup/setupPlugins'),
      import(
        /* webpackChunkName: "agGridSetup" */ '@superset-ui/core/components/ThemedAgGridReact'
      ),
    ]).then(([plugins, agGrid]) => {
      plugins.default();
      agGrid.setupAGGridModules();
    });
  }
  return pluginsPromise;
}

/**
 * Kick off the deferred plugin load without blocking the current task, so
 * registration is normally complete long before the user navigates to a
 * surface that needs it.
 */
export function scheduleDeferredPluginSetup(): void {
  const kickoff = () => {
    ensurePluginsLoaded();
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(kickoff, { timeout: 2000 });
  } else {
    setTimeout(kickoff, 0);
  }
}
