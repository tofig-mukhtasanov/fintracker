package me.tofig.fintracker.model.dto;

import java.util.List;

public record BankLineDTO(int number, List<String> cells) {}
