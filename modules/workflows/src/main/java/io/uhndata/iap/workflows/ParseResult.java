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
package io.uhndata.iap.workflows;

import java.util.List;

import org.jetbrains.annotations.NotNull;

/**
 * What one parse of a diagram has to say beyond the flow nodes it wrote.
 *
 * @param problems what the parse complained about, one line each, empty when the diagram was stored as drawn
 * @param elements the distinct kinds of elements matched against the vocabulary, e.g.
 *            {@code serviceTask|child:extensionElements|ext:addTag|handler:}
 * @param vocabulary the fingerprints of the vocabulary entries that had a part in those matches, as
 *            {@link VocabularyEntries#consultedFor} gives them
 * @version $Id$
 * @since 0.1.0
 */
public record ParseResult(@NotNull List<String> problems, @NotNull List<String> elements,
    @NotNull List<String> vocabulary)
{
    /**
     * Keeps read-only copies of the lists.
     *
     * @param problems what the parse complained about
     * @param elements the kinds of elements matched
     * @param vocabulary the fingerprints of the entries consulted
     */
    public ParseResult
    {
        problems = List.copyOf(problems);
        elements = List.copyOf(elements);
        vocabulary = List.copyOf(vocabulary);
    }

    /**
     * The result of a parse that threw, which has the failure for its one problem. What it matched before throwing is
     * lost.
     *
     * @param workflowVersionPath the path of the version whose diagram was parsed
     * @param failure what the parse threw
     * @return a result naming no elements and no entries
     */
    @NotNull
    public static ParseResult ofFailure(@NotNull final String workflowVersionPath, @NotNull final Exception failure)
    {
        return new ParseResult(ParseProblems.ofFailure(workflowVersionPath, failure).lines(), List.of(), List.of());
    }
}
