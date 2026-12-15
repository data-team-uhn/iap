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
package io.uhndata.iap.llm;

import java.io.IOException;
import java.util.List;

import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/**
 * Interface for sending chat requests to an LLM. Concrete clients (see {@link DefaultLLMClient}) are registered
 * as OSGi services with an {@code llm.provider} property naming the provider they serve, and are resolved by
 * the {@link LLMClientFactory}. The active provider and model are selected in the JCR LLM configuration
 * (see {@link LLMConfigurationService}).
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface LLMClient
{
    /**
     * Sends a multi-turn conversation with an optional system prompt and per-call request overrides, and says which
     * model answered, so a caller can record it beside the answer.
     *
     * @param systemPrompt optional system instructions (may be {@code null} or blank)
     * @param messages the ordered list of conversation turns; must alternate user/assistant
     * @param options per-call overrides such as the output-token ceiling; when {@code null}, the active model's
     *            configured settings are used unchanged
     * @return the reply, with the model asked for and what the provider said answered
     * @throws EmptyReplyException if the model answers with no visible text
     * @throws IOException if the settings cannot be read, no call slot comes free in time, or the provider cannot be
     *     reached or refuses the request
     */
    @NotNull
    LLMReply chat(@Nullable String systemPrompt, @NotNull List<LLMMessage> messages,
        @Nullable LLMRequestOptions options) throws IOException;
}
