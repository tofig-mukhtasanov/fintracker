package me.tofig.fintracker.exception;

public class WrongFilePasswordException extends InvalidInputException {

  public WrongFilePasswordException(String message) {
    super(message);
  }
}
