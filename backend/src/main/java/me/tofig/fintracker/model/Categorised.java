package me.tofig.fintracker.model;

public interface Categorised {

  Category getCategory();

  void setCategory(Category category);

  TransactionType getType();
}
