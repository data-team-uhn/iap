/*
 * Copyright 2026 DATA @ UHN. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package io.uhndata.iap.documents.internal;

/**
 * Reads a text setting an administrator gives either in the configuration or in an environment variable, such as a
 * token or a folder. Both are trimmed, and a blank value counts as unset.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class TextSetting
{
    private TextSetting()
    {
        // Utility
    }

    /**
     * Reads a setting: the configured value when set, the environment value otherwise.
     *
     * @param configured what the configuration holds, may be {@code null} or blank when unset
     * @param environmentValue what the setting's environment variable holds, may be {@code null} when unset
     * @return the value to use, or an empty string when neither is set
     */
    static String resolve(final String configured, final String environmentValue)
    {
        if (configured != null && !configured.isBlank()) {
            return configured.trim();
        }
        return environmentValue == null ? "" : environmentValue.trim();
    }
}
