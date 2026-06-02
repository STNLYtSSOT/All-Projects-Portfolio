#include <iostream>
#include <vector>
#include <stdlib.h>
#include <iomanip>

using namespace std;

int main()
{
/*
  //Section 6 Challenge
  int small_rooms{};
  int large_rooms{};
  cout << "==========Thank You for choosing Frank's Carpet Cleaning service==========" <<endl;

  cout << "How Many Small rooms do You Want Cleaned: " << endl;
  cin >> small_rooms;

  cout << "How Many Large rooms do You Want Cleaned: " << endl;
  cin >> large_rooms;

  int charge_small_rooms = 25;
  int charge_large_rooms = 35;

  double sales_tax_rate = 6.00/100.00;

  double estimate_price_small_rooms = small_rooms * charge_small_rooms;
  double estimate_price_large_rooms = large_rooms * charge_large_rooms;

  double Cost = estimate_price_small_rooms + estimate_price_large_rooms;

  double Tax_rate_rooms = (Cost) * sales_tax_rate;

  cout <<"==========================================" << endl;
  cout <<"Estimate for carpet cleaning service" << endl;
  cout <<"Number of small rooms: " << small_rooms << endl;
  cout <<"Number of large rooms: " << large_rooms << endl;
  cout <<"Price per small rooms: $" << charge_small_rooms << endl;
  cout <<"Price per large rooms: $" << charge_large_rooms << endl;
  cout <<"Cost: $" << Cost << endl;
  cout <<"Tax: $" << Tax_rate_rooms << endl;
  cout <<"This estimate is valid for 30 days" << endl;

  cout <<"Thank You For Choosing Our Services. We Hope To See You Again" <<endl;
  */


/*
  //Section 7 Challenge
    vector <int> vector_1{};
    vector <int> vector_2{};

    cout << "Dynamically allocating elements to vector 1" << endl;

    vector_1.push_back(10);
    vector_1.push_back(20);

    cout << vector_1.at(0) << endl << vector_1.at(1) << endl <<"The size of vector_1 is " << vector_1.size() << endl ;

    cout << "Dynamically allocating elements to vector 2" << endl;

    vector_2.push_back(100);
    vector_2.push_back(200);

    cout << vector_2.at(0) << endl << vector_2.at(1) << endl <<"The size of vector_2 is " << vector_2.size() << endl;

    //Declearing an empty 2d vector

    vector <vector<int>> vector_2d{};

    vector_2d.push_back(vector_1);
    vector_2d.push_back(vector_2);

    cout << "Dynamically locating elements in vector_2d" << endl;
    cout << vector_2d.at(0).at(0) << " " << vector_2d.at(0).at(1) << endl << vector_2d.at(1).at(0) << " " << vector_2d.at(1).at(1) << endl;

    int new_value = 1000;
    //vector_2d.at(0).at(0) = new_value;
    vector_1.at(0) = new_value;

    cout << "Displaying the Updated version of vector_2d" << endl;
    cout << vector_2d.at(0).at(0) << " " << vector_2d.at(0).at(1) << endl << vector_2d.at(1).at(0) << " " << vector_2d.at(1).at(1) << endl;

    cout << "Displaying newly updated elements of vector_1" << endl;
    cout << vector_1.at(0) << endl << vector_1.at(1) << endl;

    */

/*
    //SECTION 8 CHALLENGE
    int money{};
    cout << "Enter Amount In Cents: " << endl;
    cin >> money;

    double dollar = (1.00/100.00)*money;
    double change_1 = static_cast<int>(dollar) % money;
    double quarter = (1.00/25.00)*money;
    double change_2 = static_cast<int>(change_1) % static_cast<int>(dollar);
    double dime = (1.00/10.00)*money;
    double change_3 = static_cast<int>(change_2) % static_cast<int>(quarter);
    double nickel = (1.00/5.00)*money;
    double change_4 = static_cast<int>(change_3) % static_cast<int>(dime);
    double penny = (1.00/1.00)*money;
    double change_5 = static_cast<int>(change_4) % static_cast<int>(nickel);
    cout << "This is Dollar " << dollar << endl
         << change_1 << endl
         << "This is quarter " << quarter << endl
         << change_2 << endl
         << "This is dime " << dime << endl
         << change_3 << endl
         << "This is nickel " << nickel << endl
         << change_4 << endl
         << "This is penny " << penny << endl
         << change_5 << endl;

*/


    //Section 9 - Challenge
    char selection{};
    vector <int> items{};

    do{
         cout << "=====Menu=====" << endl
          << "P - Print numbers" << endl
          << "A - Add a number" << endl
          << "F - Search for a number" << endl
          << "C - Clear added numbers" << endl
          << "M - Display mean of the numbers" << endl
          << "S - Display the smallest number" << endl
          << "L - Display the largest number" << endl
          << "Q - Quit" << endl
          << "Enter your choice: ";
          cin >> selection;
          system("clear");
         if(selection == 'P' || selection == 'p'){
                 if(size(items) == 0){
                     cout <<"[] - the list is empty" <<endl;
                 }else{
                     cout <<"[";
                     for(auto item:items){
                         cout << item
                              << " ";
                     }
                     cout << "]" <<endl;

                 }

         }
         else if(selection == 'A' || selection == 'a'){
			 int sec_choice{};
			 cout <<"1.Entry with duplicates" << endl
			      <<"2.Entry without duplicates"<<endl
			      <<"   Enter Your Choice: ";
			 cin >> sec_choice;
			 if(sec_choice == 1){
			     int data_item{};
			     cout << "Enter an integer to add to the list: ";
			     cin >> data_item;
			     items.push_back(data_item);
			     cout << data_item << " Added" << endl;
			    }
			 else if(sec_choice==2){
			     int data_item{};
			     cout << "Enter an integer to add to the list: ";
			     cin >> data_item;

			     if(size(items)==0){
			         items.push_back(data_item);
			         cout << data_item << " Added" << endl;
			     }
			     else{
					 bool duplicate_value{false};
                     for(auto item:items){
					     if(item==data_item){
						     duplicate_value = true;
						     break;
				            }
					    }
					 if(duplicate_value==true){
					     cout << "Number already in the system" << endl;
					    }
					 else{
					     items.push_back(data_item);
					     cout << data_item << " Added" << endl;
					 }

					}

			    }
			 else{
                  cout <<"Invalid option. Try Again"  <<endl;
                  break;
				}

			}
		 else if(selection == 'F' || selection == 'f'){

			 if(size(items) == 0){
				 cout <<"No numbers detected in the system try again." << endl;
				}
                 else{
                     int target{};
                     cout << "Which number are you looking for: ";
                     cin >> target;

                     int compute{};
                     for(auto element:items){
						 if(element==target){
						     ++compute;
						 }

					 }

                     if(compute>0){
					     cout <<"The number "<<target<<" was found." <<endl
							  <<"It appears "<<compute<< " times in the database." << endl;

                     }
                     else{
                         cout <<"The number was not found in the system." << endl;
                     }

					}
			}

         else if(selection == 'C' || selection == 'c'){
			 if(size(items) == 0){
				 cout <<"No entery detected can't perform operation" << endl;
				}else{
                      items.clear();
                      cout << "Entries are now cleared" << endl;
                 }

			}

         else if(selection == 'M' || selection == 'm'){
			 if(size(items) == 0){
				 cout <<"Unable to calculate the mean - no data" << endl;
				}else{
					 double total{};
					 for(auto item: items){
						 total += item;
						}
					 cout << fixed << setprecision(1)
						  << "The Average of the integers in the list is:  "
						  << static_cast <double> (total) / size(items)<< endl;

					}



            }

         else if(selection == 'S' || selection == 's'){
			 if(size(items) == 0){
				 cout <<"Unable to determine the smallest number - list is empty." << endl;
				}else{
                     int smallest_item = items.at(0);
                     for(auto item:items){
                         if(smallest_item  > item ){
                             smallest_item = item;
                         }
                     }
                     cout << "The smallest number is " << smallest_item << endl;
                    }

            }
         else if(selection == 'L' || selection == 'l'){
                 if(size(items) == 0){
                     cout <<"Unable to determine the largest number - list is empty." <<endl;
                 }else{
                     int largest_item = items.at(0);
                     for(auto item:items){
                         if(largest_item < item){
                             largest_item = item;
                         }
                     }
                     cout << "The Largest number is " << largest_item << endl;
                 }

         }
         else if(selection == 'Q' || selection == 'q'){
              cout << endl;
         }
         else{
             cout << "Unknown selection, please try again" << endl;
         }


    }while (selection != 'Q' && selection != 'q');






    cout << endl;
    return 0;
}
