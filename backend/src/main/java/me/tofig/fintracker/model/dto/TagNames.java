package me.tofig.fintracker.model.dto;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import me.tofig.fintracker.model.Tag;

final class TagNames {

  private TagNames() {}

  static Set<Tag> toTags(List<String> names) {
    return names == null
        ? new LinkedHashSet<>()
        : names.stream()
            .filter(name -> name != null && !name.isBlank())
            .map(String::strip)
            .distinct()
            .map(Tag::new)
            .collect(Collectors.toCollection(LinkedHashSet::new));
  }
}
