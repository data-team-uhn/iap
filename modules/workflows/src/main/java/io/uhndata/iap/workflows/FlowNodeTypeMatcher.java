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

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/**
 * Picks the vocabulary entry a BPMN element matches, and says which other entries had a part in the choice.
 *
 * <p>The entry picked has the highest {@code priority} among those that accept the element. A tie goes to the entry
 * whose node name sorts first, then to the one whose path does.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class FlowNodeTypeMatcher
{
    private static final Comparator<FlowNodeTypeCandidate> MOST_SPECIFIC_FIRST =
        Comparator.comparingLong(FlowNodeTypeCandidate::priority).reversed()
            .thenComparing(FlowNodeTypeCandidate::name).thenComparing(FlowNodeTypeCandidate::path);

    /** The entries by the element they match, most specific first. */
    private final Map<String, List<FlowNodeTypeCandidate>> candidates;

    /**
     * The entries one element was matched against.
     *
     * @param winner the entry it matches, or {@code null} if none does
     * @param passedOver the entries that accept the element and outrank the winner, but cannot be used
     * @param namedByHandler the entries whose extension element the element names in its {@code iap:handler}
     *            attribute, when the winner is a generic entry
     * @since 0.1.0
     */
    public record Match(@Nullable FlowNodeTypeCandidate winner, @NotNull List<FlowNodeTypeCandidate> passedOver,
        @NotNull List<FlowNodeTypeCandidate> namedByHandler)
    {
        /**
         * Keeps read-only copies of the lists.
         *
         * @param winner the entry the element matches, or {@code null} if none does
         * @param passedOver the unusable entries that outrank the winner
         * @param namedByHandler the entries the element names by attribute
         */
        public Match
        {
            passedOver = List.copyOf(passedOver);
            namedByHandler = List.copyOf(namedByHandler);
        }

        /**
         * Every entry that had a part in the match.
         *
         * @return the entries, possibly with repeats
         */
        @NotNull
        public Stream<FlowNodeTypeCandidate> consulted()
        {
            return Stream.of(this.passedOver.stream(), Stream.ofNullable(this.winner), this.namedByHandler.stream())
                .flatMap(entries -> entries);
        }
    }

    /**
     * Prepares to match against a vocabulary.
     *
     * @param vocabulary all its entries, in any order
     */
    public FlowNodeTypeMatcher(@NotNull final Collection<FlowNodeTypeCandidate> vocabulary)
    {
        this.candidates = vocabulary.stream().sorted(MOST_SPECIFIC_FIRST)
            .collect(Collectors.groupingBy(FlowNodeTypeCandidate::xmlElement));
    }

    /**
     * Matches an element.
     *
     * @param signature the element's signature
     * @return the entry it matches, and those consulted along the way
     */
    @NotNull
    public Match match(@NotNull final ElementSignature signature)
    {
        final List<FlowNodeTypeCandidate> sameElement =
            this.candidates.getOrDefault(signature.element(), List.of());
        final List<FlowNodeTypeCandidate> passedOver = new ArrayList<>();
        for (final FlowNodeTypeCandidate candidate : sameElement) {
            if (!candidate.accepts(signature)) {
                continue;
            }
            if (candidate.usable()) {
                return new Match(candidate, passedOver, namedByHandler(signature, candidate, sameElement));
            }
            passedOver.add(candidate);
        }
        return new Match(null, passedOver, List.of());
    }

    private static List<FlowNodeTypeCandidate> namedByHandler(final ElementSignature signature,
        final FlowNodeTypeCandidate winner, final List<FlowNodeTypeCandidate> sameElement)
    {
        return winner.xmlExtensionElement() != null || signature.handler().isEmpty() ? List.of()
            : sameElement.stream().filter(entry -> signature.handler().equals(entry.xmlExtensionElement())).toList();
    }
}
