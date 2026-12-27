package me.tofig.fintracker.model;

import java.math.BigDecimal;
import me.tofig.fintracker.model.dto.CategoryTotalDTO;

public record CategoryTotal(Long categoryId, BigDecimal amount) {

  public CategoryTotalDTO toDTO() {
    return new CategoryTotalDTO(categoryId, amount);
  }
}
